import { requireApiKey, resolveApiKeyForProvider } from "openclaw/plugin-sdk/provider-auth-runtime";
import type { OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";
import { normalizeResolvedSecretInputString } from "openclaw/plugin-sdk/secret-input";
import type { OpenClawConfig } from "openclaw/plugin-sdk/config-runtime";
import type {
  RealtimeTranscriptionProviderPlugin,
  RealtimeTranscriptionProviderConfig,
  RealtimeTranscriptionProviderConfiguredContext,
  RealtimeTranscriptionProviderResolveConfigContext,
  RealtimeTranscriptionSession,
  RealtimeTranscriptionSessionCreateRequest,
} from "openclaw/plugin-sdk/realtime-transcription";
import { asObject, trimToUndefined } from "openclaw/plugin-sdk/speech";
import { RealtimeTranscription, AudioEncoding, type RealtimeConnection } from "@mistralai/mistralai/extra/realtime";

const DEFAULT_MISTRAL_STT_MODEL = "voxtral-mini-transcribe-realtime-2602";
const DEFAULT_MISTRAL_STT_SAMPLE_RATE = 16000;
const MISTRAL_BASE_URL = "https://api.mistral.ai/v1";

type MistralSttProviderConfig = {
  apiKey?: string;
  baseUrl: string;
  model: string;
  sampleRate: number;
};

function normalizeProviderId(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().toLowerCase() : undefined;
}

function hasConfiguredSecret(value: unknown): boolean {
  return (typeof value === "string" && value.trim().length > 0) || asObject(value) != null;
}

function normalizePositiveInt(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function normalizeMistralSttBaseUrl(baseUrl?: string): string {
  const trimmed = baseUrl?.trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : MISTRAL_BASE_URL;
}

function findMistralModelProviderConfig(
  cfg: OpenClawConfig | undefined,
): Record<string, unknown> | undefined {
  const providers = asObject(cfg?.models?.providers);
  if (!providers) {
    return undefined;
  }
  for (const [providerId, providerConfig] of Object.entries(providers)) {
    if (normalizeProviderId(providerId) === "mistral") {
      return asObject(providerConfig);
    }
  }
  return undefined;
}

function resolveMistralCfgAuthKind(
  cfg: OpenClawConfig | undefined,
): "configured" | "empty-order" | "none" {
  const order = asObject(cfg?.auth?.order);
  if (order) {
    for (const [key, val] of Object.entries(order)) {
      if (normalizeProviderId(key) === "mistral") {
        return Array.isArray(val) && val.length > 0 ? "configured" : "empty-order";
      }
    }
  }
  const profiles = asObject(cfg?.auth?.profiles);
  if (
    profiles &&
    Object.values(profiles).some(
      (profile) => normalizeProviderId(asObject(profile)?.provider) === "mistral",
    )
  ) {
    return "configured";
  }
  return "none";
}

function normalizeMistralSttProviderConfig(
  rawConfig: Record<string, unknown>,
  cfg: OpenClawConfig | undefined,
): MistralSttProviderConfig {
  const providers = asObject(rawConfig.providers);
  const raw = asObject(providers?.voxtral) ?? asObject(rawConfig.voxtral);
  const modelProvider = findMistralModelProviderConfig(cfg);
  return {
    apiKey: normalizeResolvedSecretInputString({
      value: raw?.apiKey,
      path: "realtimeTranscription.providers.voxtral.apiKey",
    }),
    baseUrl: normalizeMistralSttBaseUrl(
      trimToUndefined(raw?.baseUrl) ??
        trimToUndefined(process.env.MISTRAL_STT_BASE_URL) ??
        trimToUndefined(modelProvider?.baseUrl),
    ),
    model: trimToUndefined(raw?.model) ?? DEFAULT_MISTRAL_STT_MODEL,
    sampleRate: normalizePositiveInt(raw?.sampleRate) ?? DEFAULT_MISTRAL_STT_SAMPLE_RATE,
  };
}

function readMistralSttProviderConfig(
  config: RealtimeTranscriptionProviderConfig,
  cfg?: OpenClawConfig,
): MistralSttProviderConfig {
  const normalized = normalizeMistralSttProviderConfig({}, cfg);
  return {
    apiKey: trimToUndefined(config.apiKey) ?? normalized.apiKey,
    baseUrl: normalizeMistralSttBaseUrl(
      trimToUndefined(config.baseUrl) ?? normalized.baseUrl,
    ),
    model: trimToUndefined(config.model) ?? normalized.model,
    sampleRate: normalizePositiveInt(config.sampleRate) ?? normalized.sampleRate,
  };
}

function toMistralSdkServerUrl(baseUrl: string): string {
  return baseUrl.replace(/\/v1$/, "");
}

function createMistralTranscriptionSession(
  providerConfig: RealtimeTranscriptionProviderConfig,
  req: RealtimeTranscriptionSessionCreateRequest,
  api: OpenClawPluginApi | undefined,
): RealtimeTranscriptionSession {
  const config = readMistralSttProviderConfig(providerConfig);
  let _connection: RealtimeConnection | undefined;
  let _isConnected = false;
  let _isClosed = false;
  let _speechStartFired = false;
  const _audioQueue: Buffer[] = [];

  return {
    connect: async () => {
      try {
        let apiKey = config.apiKey ?? trimToUndefined(process.env.MISTRAL_API_KEY);
        if (!apiKey) {
          const auth = await resolveApiKeyForProvider({ provider: "mistral" });
          apiKey = requireApiKey(auth, "mistral");
        }

        const rtClient = new RealtimeTranscription({
          apiKey,
          serverURL: toMistralSdkServerUrl(config.baseUrl),
        });

        _connection = await rtClient.connect(config.model, {
          audioFormat: { encoding: AudioEncoding.PcmS16le, sampleRate: config.sampleRate },
        });

        _isConnected = true;
        _isClosed = false;

        // Flush any audio that arrived during the handshake
        while (_audioQueue.length > 0 && !_isClosed) {
          void _connection.sendAudio(_audioQueue.shift()!);
        }

        void (async () => {
          try {
            for await (const event of _connection!) {
              if (_isClosed) break;

              if ("raw" in event) {
                // unknown/unparseable event — skip
                continue;
              }

              if (event.type === "transcription.text.delta") {
                if (!_speechStartFired) {
                  _speechStartFired = true;
                  req.onSpeechStart?.();
                }
                if (event.text) req.onPartial?.(event.text);
              } else if (event.type === "transcription.done") {
                if (event.text) req.onTranscript?.(event.text);
                _speechStartFired = false;
              } else if ("error" in event && event.error != null) {
                const detail = event.error as { message?: unknown };
                const msg =
                  typeof detail.message === "string"
                    ? detail.message
                    : JSON.stringify(detail.message);
                req.onError?.(new Error(msg));
              }
            }
          } catch (err) {
            if (!_isClosed) {
              api?.logger.error(`[voxtral] STT event loop error: ${err}`);
              req.onError?.(err instanceof Error ? err : new Error(String(err)));
            }
          } finally {
            _isConnected = false;
          }
        })();
      } catch (error) {
        api?.logger.error(`[voxtral] STT connect failed: ${error}`);
        req.onError?.(error instanceof Error ? error : new Error(String(error)));
        throw error;
      }
    },

    sendAudio: (audio: Buffer) => {
      if (_isClosed) {
        throw new Error("Connection is closed");
      }
      if (!_isConnected || !_connection) {
        // Still connecting — queue for flush after handshake
        _audioQueue.push(audio);
        return;
      }
      void _connection.sendAudio(audio);
    },

    close: () => {
      _isClosed = true;
      _isConnected = false;
      const conn = _connection;
      _connection = undefined;
      if (conn) void conn.close();
    },

    isConnected: () => _isConnected && !_isClosed,
  };
}

export function buildMistralTranscriptionProvider(api?: OpenClawPluginApi): RealtimeTranscriptionProviderPlugin {
  return {
    id: "voxtral",
    label: "Voxtral STT",
    autoSelectOrder: 15,
    resolveConfig: ({ cfg, rawConfig }: RealtimeTranscriptionProviderResolveConfigContext) =>
      normalizeMistralSttProviderConfig(rawConfig, cfg as OpenClawConfig | undefined),
    isConfigured: ({ cfg, providerConfig }: RealtimeTranscriptionProviderConfiguredContext) => {
      const c = cfg as OpenClawConfig | undefined;
      const config = readMistralSttProviderConfig(providerConfig, c);
      return (
        Boolean(config.apiKey) ||
        Boolean(trimToUndefined(process.env.MISTRAL_API_KEY)) ||
        hasConfiguredSecret(findMistralModelProviderConfig(c)?.apiKey) ||
        resolveMistralCfgAuthKind(c) === "configured"
      );
    },
    createSession: (req: RealtimeTranscriptionSessionCreateRequest) =>
      createMistralTranscriptionSession(req.providerConfig, req, api),
  };
}
