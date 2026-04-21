/**
 * Mistral Realtime Transcription Provider
 *
 * Uses the Mistral Realtime Transcription API for streaming speech-to-text with:
 * - PCM S16LE audio (converted from mu-law on the fly for telephony sources)
 * - Client-side silence detection for turn segmentation (Mistral has no server VAD)
 * - Partial transcript accumulation for real-time UI updates
 *
 * @see https://docs.mistral.ai/capabilities/audio/speech_to_text/realtime_transcription
 */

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
import { RealtimeTranscription, AudioEncoding } from "@mistralai/mistralai/extra/realtime";
import type { RealtimeConnection } from "@mistralai/mistralai/extra/realtime";

const DEFAULT_MISTRAL_STT_MODEL = "voxtral-mini-transcribe-realtime-2602";
const DEFAULT_MISTRAL_API_KEY_PLACEHOLDER = "";
const DEFAULT_MISTRAL_STT_SAMPLE_RATE = 16000;
const TWILIO_INPUT_SAMPLE_RATE = 8000;
const MISTRAL_BASE_URL = "https://api.mistral.ai/v1";
const DEFAULT_SILENCE_DURATION_MS = 800;
const DEFAULT_CONNECT_TIMEOUT_MS = 10_000;
/** Minimum RMS energy to treat a PCM chunk as speech rather than silence/background. */
const SPEECH_ENERGY_THRESHOLD = 300;

const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_DELAY_MS = 1000;

// ---------------------------------------------------------------------------
// Config types
// ---------------------------------------------------------------------------

type MistralSttProviderConfig = {
  apiKey?: string;
  baseUrl: string;
  model: string;
  sampleRate: number;
  silenceDurationMs: number;
  connectTimeoutMs: number;
};

// ---------------------------------------------------------------------------
// Config normalization
// ---------------------------------------------------------------------------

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

function normalizePositiveNumber(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function normalizeMistralSttBaseUrl(baseUrl?: string): string {
  const trimmed = baseUrl?.trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : MISTRAL_BASE_URL;
}

function toMistralSdkServerUrl(baseUrl: string): string {
  return baseUrl.replace(/\/v1$/, "");
}

function findMistralModelProviderConfig(
  cfg: OpenClawConfig | undefined,
): Record<string, unknown> | undefined {
  const providers = asObject(cfg?.models?.providers);
  if (!providers) return undefined;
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
  const direct = asObject(rawConfig);
  const providers = asObject(rawConfig.providers);
  const nested = asObject(providers?.voxtral) ?? asObject(rawConfig.voxtral);
  const raw = nested ?? direct;
  const modelProvider = findMistralModelProviderConfig(cfg);
  return {
    apiKey:
      normalizeResolvedSecretInputString({
        value: raw?.apiKey ?? DEFAULT_MISTRAL_API_KEY_PLACEHOLDER,
        path: "realtimeTranscription.providers.voxtral.apiKey",
      }) || undefined,
    baseUrl: normalizeMistralSttBaseUrl(
      trimToUndefined(raw?.baseUrl) ??
        trimToUndefined(process.env.MISTRAL_STT_BASE_URL) ??
        trimToUndefined(modelProvider?.baseUrl),
    ),
    model: trimToUndefined(raw?.model) ?? DEFAULT_MISTRAL_STT_MODEL,
    sampleRate: normalizePositiveInt(raw?.sampleRate) ?? DEFAULT_MISTRAL_STT_SAMPLE_RATE,
    silenceDurationMs:
      normalizePositiveNumber(raw?.silenceDurationMs) ?? DEFAULT_SILENCE_DURATION_MS,
    connectTimeoutMs:
      normalizePositiveInt(raw?.connectTimeoutMs) ?? DEFAULT_CONNECT_TIMEOUT_MS,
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
    silenceDurationMs:
      normalizePositiveNumber(config.silenceDurationMs) ?? normalized.silenceDurationMs,
    connectTimeoutMs:
      normalizePositiveInt(config.connectTimeoutMs) ?? normalized.connectTimeoutMs,
  };
}

// ---------------------------------------------------------------------------
// Mu-law → PCM S16LE conversion (Twilio sends mu-law 8kHz)
// ---------------------------------------------------------------------------

function mulawToLinear(mulaw: number): number {
  mulaw = ~mulaw & 0xff;
  const sign = mulaw & 0x80;
  const exponent = (mulaw >> 4) & 0x07;
  const mantissa = mulaw & 0x0f;
  let sample = ((mantissa << 3) + 132) << exponent;
  sample -= 132;
  return sign ? -sample : sample;
}

function mulawToPcm(mulaw: Buffer): Buffer {
  const pcm = Buffer.alloc(mulaw.length * 2);
  for (let i = 0; i < mulaw.length; i++) {
    pcm.writeInt16LE(mulawToLinear(mulaw[i]!), i * 2);
  }
  return pcm;
}

function upsamplePcm16leBy2(pcm8k: Buffer): Buffer {
  const inputSamples = Math.floor(pcm8k.length / 2);
  if (inputSamples <= 0) return Buffer.alloc(0);
  if (inputSamples === 1) {
    const only = pcm8k.readInt16LE(0);
    const out = Buffer.alloc(4);
    out.writeInt16LE(only, 0);
    out.writeInt16LE(only, 2);
    return out;
  }

  const out = Buffer.alloc(inputSamples * 4);
  let outOffset = 0;
  for (let i = 0; i < inputSamples - 1; i++) {
    const current = pcm8k.readInt16LE(i * 2);
    const next = pcm8k.readInt16LE((i + 1) * 2);
    out.writeInt16LE(current, outOffset);
    outOffset += 2;
    out.writeInt16LE(Math.round((current + next) / 2), outOffset);
    outOffset += 2;
  }
  const last = pcm8k.readInt16LE((inputSamples - 1) * 2);
  out.writeInt16LE(last, outOffset);
  outOffset += 2;
  out.writeInt16LE(last, outOffset);
  return out;
}

// ---------------------------------------------------------------------------
// Speech energy detection
// ---------------------------------------------------------------------------

/**
 * Returns true when the PCM chunk has RMS energy above the speech threshold.
 * Mu-law decoded silence is very close to 0; speech is well above the threshold.
 */
function hasSpeechEnergy(pcm: Buffer): boolean {
  const samples = Math.floor(pcm.length / 2);
  if (samples === 0) return false;
  let sumSq = 0;
  for (let i = 0; i < samples; i++) {
    const s = pcm.readInt16LE(i * 2);
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples) >= SPEECH_ENERGY_THRESHOLD;
}

// ---------------------------------------------------------------------------
// Session implementation
// ---------------------------------------------------------------------------

function createMistralTranscriptionSession(
  providerConfig: RealtimeTranscriptionProviderConfig,
  req: RealtimeTranscriptionSessionCreateRequest,
  api: OpenClawPluginApi | undefined,
): RealtimeTranscriptionSession {
  const config = readMistralSttProviderConfig(providerConfig);

  let _connection: RealtimeConnection | undefined;
  let _isConnected = false;
  let _isClosed = false;
  let _speechStarted = false;
  let _pendingTranscript = "";
  let _silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let _reconnectAttempts = 0;
  let _resolvedApiKey: string | undefined;

  function resetSilenceTimer(): void {
    if (_silenceTimer !== null) clearTimeout(_silenceTimer);
    _silenceTimer = setTimeout(() => {
      _silenceTimer = null;
      if (_connection && !_connection.isClosed) {
        void _connection.flushAudio();
      }
    }, config.silenceDurationMs);
  }

  function resetSpeechState(): void {
    _speechStarted = false;
    _pendingTranscript = "";
    if (_silenceTimer !== null) {
      clearTimeout(_silenceTimer);
      _silenceTimer = null;
    }
  }

  async function doConnect(apiKey: string): Promise<void> {
    const serverUrl = toMistralSdkServerUrl(config.baseUrl);
    const rtClient = new RealtimeTranscription({
      apiKey,
      serverURL: serverUrl,
    });

    try {
      _connection = await rtClient.connect(config.model, {
        serverUrl,
        timeoutMs: config.connectTimeoutMs,
        audioFormat: { encoding: AudioEncoding.PcmS16le, sampleRate: config.sampleRate },
      });
    } catch (error) {
      const detail = formatRealtimeConnectError(error);
      throw new Error(
        `Mistral realtime transcription connect failed (baseUrl=${config.baseUrl}, model=${config.model}, sampleRate=${config.sampleRate}): ${detail}`,
        error instanceof Error ? { cause: error } : undefined,
      );
    }

    _isConnected = true;

    void (async () => {
      try {
        for await (const event of _connection!) {
          if (_isClosed) break;
          if ("raw" in event) continue;

          if (event.type === "transcription.text.delta") {
            if (!_speechStarted) {
              _speechStarted = true;
              req.onSpeechStart?.();
            }
            if (event.text) {
              _pendingTranscript += event.text;
              req.onPartial?.(_pendingTranscript);
            }
          } else if (event.type === "transcription.done") {
            if (event.text) req.onTranscript?.(event.text);
            _pendingTranscript = "";
            _speechStarted = false;
          } else if ("error" in event && event.error != null) {
            const detail = event.error as { message?: unknown; code?: unknown };
            const msg =
              typeof detail.message === "string"
                ? detail.message
                : JSON.stringify(detail.message);
            const code = detail.code != null ? ` (code: ${detail.code})` : "";
            req.onError?.(new Error(`Mistral realtime error${code}: ${msg}`));
          }
        }
      } catch (err) {
        if (!_isClosed) {
          api?.logger.error(`[voxtral] STT event loop error: ${err}`);
          req.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      } finally {
        _isConnected = false;
        resetSpeechState();
        if (!_isClosed) void attemptReconnect();
      }
    })();
  }

  async function attemptReconnect(): Promise<void> {
    if (_isClosed || !_resolvedApiKey) return;
    if (_reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      req.onError?.(new Error("Mistral realtime transcription reconnect limit reached"));
      return;
    }
    _reconnectAttempts++;
    const delay = RECONNECT_DELAY_MS * 2 ** (_reconnectAttempts - 1);
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (_isClosed) return;
    try {
      await doConnect(_resolvedApiKey);
    } catch (err) {
      req.onError?.(err instanceof Error ? err : new Error(String(err)));
      await attemptReconnect();
    }
  }

  return {
    connect: async () => {
      _isClosed = false;
      _reconnectAttempts = 0;
      try {
        const envApiKey = trimToUndefined(process.env.MISTRAL_API_KEY);
        let apiKey = config.apiKey ?? envApiKey;
        let apiKeySource: string = config.apiKey ? "config.realtimeTranscription.providers.voxtral.apiKey" : envApiKey ? "env.MISTRAL_API_KEY" : "auth.mistral";
        if (!apiKey) {
          const auth = await resolveApiKeyForProvider({ provider: "mistral", cfg: req.cfg as OpenClawConfig | undefined });
          apiKey = requireApiKey(auth, "mistral");
          apiKeySource = "auth.mistral";
        }
        api?.logger.info(
          `[voxtral] STT connect auth source=${apiKeySource} key=${maskApiKey(apiKey)} configKeyPresent=${config.apiKey ? "yes" : "no"} envKeyPresent=${envApiKey ? "yes" : "no"}`,
        );
        _resolvedApiKey = apiKey;
        await doConnect(apiKey);
      } catch (error) {
        api?.logger.error(`[voxtral] STT connect failed: ${error}`);
        req.onError?.(error instanceof Error ? error : new Error(String(error)));
        throw error;
      }
    },

    sendAudio: (audio: Buffer) => {
      if (_isClosed || !_isConnected || !_connection || _connection.isClosed) return;

      // Twilio sends mu-law 8kHz; decode to PCM S16LE and upsample to 16kHz
      // before sending to Mistral so the realtime STT frontend gets the sample
      // rate it expects, even though the source call leg remains narrowband.
      const pcm8k = mulawToPcm(audio);
      const pcm =
        config.sampleRate === TWILIO_INPUT_SAMPLE_RATE ? pcm8k : upsamplePcm16leBy2(pcm8k);
      void _connection.sendAudio(pcm);

      // Only reset the silence timer on speech-energy chunks.
      // Twilio streams continuously (including silence between turns),
      // so resetting on every chunk would prevent the timer from firing.
      if (hasSpeechEnergy(pcm8k)) {
        resetSilenceTimer();
      }
    },

    close: () => {
      _isClosed = true;
      _isConnected = false;
      resetSpeechState();
      const conn = _connection;
      _connection = undefined;
      if (conn) void conn.close();
    },

    isConnected: () => _isConnected && !_isClosed,
  };
}

function formatRealtimeConnectError(error: unknown): string {
  if (error instanceof Error) {
    const detail = error as Error & {
      code?: unknown;
      payload?: unknown;
      rawPayload?: unknown;
      cause?: unknown;
    };
    const parts = [detail.message];
    if (detail.code != null) parts.push(`code=${String(detail.code)}`);
    if (detail.cause instanceof Error) {
      parts.push(`cause.name=${detail.cause.name}`);
      parts.push(`cause.message=${detail.cause.message}`);
      const causeDetail = detail.cause as Error & {
        code?: unknown;
        payload?: unknown;
        rawPayload?: unknown;
        cause?: unknown;
      };
      if (causeDetail.code != null) parts.push(`cause.code=${String(causeDetail.code)}`);
      if (causeDetail.payload != null) parts.push(`cause.payload=${JSON.stringify(causeDetail.payload)}`);
      if (causeDetail.rawPayload != null) parts.push(`cause.rawPayload=${JSON.stringify(causeDetail.rawPayload)}`);
      if (causeDetail.cause instanceof Error) {
        parts.push(`cause.cause.name=${causeDetail.cause.name}`);
        parts.push(`cause.cause.message=${causeDetail.cause.message}`);
      } else if (causeDetail.cause != null) {
        parts.push(`cause.cause=${String(causeDetail.cause)}`);
      }
    } else if (detail.cause != null) {
      parts.push(`cause=${String(detail.cause)}`);
    }
    if (detail.payload != null) parts.push(`payload=${JSON.stringify(detail.payload)}`);
    if (detail.rawPayload != null) parts.push(`rawPayload=${JSON.stringify(detail.rawPayload)}`);
    return parts.join(" | ");
  }
  return String(error);
}

function maskApiKey(value: string | undefined): string {
  const v = trimToUndefined(value);
  if (!v) return "absent";
  if (v.length <= 12) return `${v.slice(0, 3)}...${v.slice(-3)}`;
  return `${v.slice(0, 6)}...${v.slice(-6)}`;
}

// ---------------------------------------------------------------------------
// Provider factory
// ---------------------------------------------------------------------------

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
