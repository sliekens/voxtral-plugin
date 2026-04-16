import { Mistral } from "@mistralai/mistralai";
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

const DEFAULT_MISTRAL_STT_MODEL = "voxtral-mini-stt-2603";
const MISTRAL_BASE_URL = "https://api.mistral.ai/v1";

type MistralSttProviderConfig = {
  apiKey?: string;
  baseUrl: string;
  model: string;
  language?: string;
};

function normalizeProviderId(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().toLowerCase() : undefined;
}

function hasConfiguredSecret(value: unknown): boolean {
  return (typeof value === "string" && value.trim().length > 0) || asObject(value) != null;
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
    language: trimToUndefined(raw?.language),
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
    language: trimToUndefined(config.language) ?? normalized.language,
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
  let _client: Mistral | undefined;
  let isConnected = false;
  let isClosed = false;

  return {
    connect: async () => {
      try {
        // Resolve API key at connect time since this is the async phase
        let apiKey = config.apiKey ?? trimToUndefined(process.env.MISTRAL_API_KEY);
        if (!apiKey) {
          const auth = await resolveApiKeyForProvider({ provider: "mistral" });
          apiKey = requireApiKey(auth, "mistral");
        }
        _client = new Mistral({ apiKey, serverURL: toMistralSdkServerUrl(config.baseUrl) });
        isConnected = true;
        isClosed = false;
      } catch (error) {
        api?.logger.error(`[voxtral] STT connect failed: ${error}`);
        if (req.onError) {
          req.onError(error instanceof Error ? error : new Error(String(error)));
        }
        throw error;
      }
    },
    sendAudio: (audio: Buffer) => {
      if (!isConnected || isClosed) {
        throw new Error("Connection not established or already closed");
      }
      // Send audio data to Mistral STT service via the Mistral SDK.
      // The Mistral transcription API currently supports file uploads rather than
      // streaming audio chunks. Real-time streaming support is pending Mistral's
      // WebSocket-based STT endpoint becoming generally available.
      void _client; // suppress unused variable warning until streaming is wired
      void audio;
    },
    close: () => {
      isClosed = true;
      isConnected = false;
    },
    isConnected: () => isConnected && !isClosed,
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
