import { Mistral } from "@mistralai/mistralai";
import { requireApiKey, resolveApiKeyForProvider } from "openclaw/plugin-sdk/provider-auth-runtime";
import { normalizeResolvedSecretInputString } from "openclaw/plugin-sdk/secret-input";
import type { OpenClawConfig } from "openclaw/plugin-sdk/config-runtime";
import type {
  SpeechProviderPlugin,
  SpeechDirectiveTokenParseContext,
  SpeechProviderConfig,
  SpeechProviderOverrides,
  SpeechProviderResolveConfigContext,
  SpeechProviderResolveTalkConfigContext,
  SpeechProviderResolveTalkOverridesContext,
  SpeechProviderConfiguredContext,
  SpeechSynthesisRequest,
  SpeechTelephonySynthesisRequest,
} from "openclaw/plugin-sdk/speech";
import {
  asObject,
  trimToUndefined,
  truncateErrorDetail,
} from "openclaw/plugin-sdk/speech";

const DEFAULT_VOXTRAL_TTS_MODEL = "voxtral-mini-tts-2603";
const MISTRAL_BASE_URL = "https://api.mistral.ai/v1";

type VoxtralProviderConfig = {
  apiKey?: string;
  baseUrl: string;
  model: string;
  voice: string;
};

type VoxtralTtsOverrides = {
  model?: string;
  voice?: string;
};

function normalizeProviderId(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().toLowerCase() : undefined;
}

function hasConfiguredSecret(value: unknown): boolean {
  return (typeof value === "string" && value.trim().length > 0) || asObject(value) != null;
}

function normalizeVoxtralTtsBaseUrl(baseUrl?: string): string {
  const trimmed = baseUrl?.trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : MISTRAL_BASE_URL;
}

function findVoxtralModelProviderConfig(
  cfg: OpenClawConfig | undefined,
): Record<string, unknown> | undefined {
  const providers = asObject(cfg?.models?.providers);
  if (!providers) {
    return undefined;
  }
  for (const [providerId, providerConfig] of Object.entries(providers)) {
    if (normalizeProviderId(providerId) === "voxtral") {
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
      (profile) => normalizeProviderId(asObject(profile as object)?.provider) === "mistral",
    )
  ) {
    return "configured";
  }
  return "none";
}

function normalizeVoxtralProviderConfig(
  rawConfig: Record<string, unknown>,
  cfg: OpenClawConfig | undefined,
): VoxtralProviderConfig {
  const providers = asObject(rawConfig.providers);
  const raw = asObject(providers?.voxtral) ?? asObject(rawConfig.voxtral);
  const modelProvider = findVoxtralModelProviderConfig(cfg);
  return {
    apiKey: normalizeResolvedSecretInputString({
      value: raw?.apiKey,
      path: "messages.tts.providers.voxtral.apiKey",
    }),
    baseUrl: normalizeVoxtralTtsBaseUrl(
      trimToUndefined(raw?.baseUrl) ??
        trimToUndefined(process.env.VOXTRAL_TTS_BASE_URL) ??
        trimToUndefined(modelProvider?.baseUrl),
    ),
    model: trimToUndefined(raw?.model) ?? DEFAULT_VOXTRAL_TTS_MODEL,
    voice: trimToUndefined(raw?.voice) ?? "",
  };
}

function readVoxtralProviderConfig(
  config: SpeechProviderConfig,
  cfg: OpenClawConfig | undefined,
): VoxtralProviderConfig {
  const normalized = normalizeVoxtralProviderConfig({}, cfg);
  return {
    apiKey: trimToUndefined(config.apiKey) ?? normalized.apiKey,
    baseUrl: normalizeVoxtralTtsBaseUrl(
      trimToUndefined(config.baseUrl) ?? normalized.baseUrl,
    ),
    model: trimToUndefined(config.model) ?? normalized.model,
    voice: trimToUndefined(config.voice) ?? normalized.voice,
  };
}

function readVoxtralOverrides(
  overrides: SpeechProviderOverrides | undefined,
): VoxtralTtsOverrides {
  if (!overrides) {
    return {};
  }
  return {
    model: trimToUndefined(overrides.model),
    voice: trimToUndefined(overrides.voice),
  };
}

function parseDirectiveToken(ctx: SpeechDirectiveTokenParseContext) {
  switch (ctx.key) {
    case "voxtralvoice":
    case "voxtralvoiceid":
    case "voxtral_voice":
    case "voxtral_voice_id":
      if (!ctx.policy.allowVoice) {
        return { handled: true };
      }
      if (!ctx.value.trim()) {
        return { handled: true, warnings: [`invalid Voxtral voice "${ctx.value}"`] };
      }
      return { handled: true, overrides: { voice: ctx.value.trim() } };
    case "voxtralmodel":
    case "voxtralmodelid":
    case "voxtral_model":
      if (!ctx.policy.allowModelId) {
        return { handled: true };
      }
      if (!ctx.value.trim()) {
        return { handled: true, warnings: [`invalid Voxtral model "${ctx.value}"`] };
      }
      return { handled: true, overrides: { model: ctx.value.trim() } };
    default:
      return { handled: false };
  }
}

function getRiffChunkSpan(chunkSize: number): number {
  // RIFF chunks are word-aligned, so odd-length payloads include a 1-byte pad.
  return 8 + chunkSize + (chunkSize % 2);
}

type WavFmt = {
  audioFormat: number;
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
};

function parseWavChunk(buffer: Buffer): WavFmt & { audioData: Buffer } {
  if (buffer.length < 12) {
    throw new Error("Voxtral TTS WAV response too short");
  }
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error("Voxtral TTS WAV response is not a valid RIFF/WAVE file");
  }
  // Scan all chunks from byte 12 — fmt may not be first (e.g. JUNK/LIST may precede it)
  let fmt: WavFmt | undefined;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkId === "fmt ") {
      // fmt chunk data layout: audioFormat(2) numChannels(2) sampleRate(4)
      //   byteRate(4) blockAlign(2) bitsPerSample(2) — 16 bytes minimum
      if (chunkSize < 16 || buffer.length < offset + 24) {
        throw new Error("Voxtral TTS WAV response fmt chunk too short");
      }
      fmt = {
        audioFormat: buffer.readUInt16LE(offset + 8),
        numChannels: buffer.readUInt16LE(offset + 10),
        sampleRate: buffer.readUInt32LE(offset + 12),
        bitsPerSample: buffer.readUInt16LE(offset + 22),
      };
    } else if (chunkId === "data") {
      if (!fmt) {
        throw new Error("Voxtral TTS WAV response data chunk before fmt chunk");
      }
      const audioData = buffer.subarray(offset + 8, offset + 8 + chunkSize);
      return { audioData, ...fmt };
    }
    offset += getRiffChunkSpan(chunkSize);
  }
  if (!fmt) {
    throw new Error("Voxtral TTS WAV response missing fmt chunk");
  }
  throw new Error("Voxtral TTS WAV response missing data chunk");
}

/**
 * Decode a Voxtral WAV response to mono s16le PCM.
 * Handles f32le (audioFormat=3) and s16le (audioFormat=1) WAV sources.
 * Returns the raw s16le buffer and the sample rate from the WAV header.
 */
export function decodeVoxtralWavToS16le(
  buffer: Buffer,
): { audioBuffer: Buffer; sampleRate: number } {
  const { audioData, sampleRate, numChannels, bitsPerSample, audioFormat } =
    parseWavChunk(buffer);

  if (audioFormat === 3 && bitsPerSample === 32) {
    // f32le → s16le (mix to mono if needed)
    const samplesPerFrame = numChannels;
    const frames = Math.floor(audioData.length / (4 * samplesPerFrame));
    const output = Buffer.alloc(frames * 2);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let ch = 0; ch < samplesPerFrame; ch++) {
        sum += audioData.readFloatLE((i * samplesPerFrame + ch) * 4);
      }
      const sample = Math.round((sum / samplesPerFrame) * 32767);
      output.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i * 2);
    }
    return { audioBuffer: output, sampleRate };
  }

  if (audioFormat === 1 && bitsPerSample === 16) {
    // Already s16le — mix to mono if needed
    if (numChannels === 1) {
      return { audioBuffer: audioData, sampleRate };
    }
    const frames = Math.floor(audioData.length / (2 * numChannels));
    const output = Buffer.alloc(frames * 2);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        sum += audioData.readInt16LE((i * numChannels + ch) * 2);
      }
      output.writeInt16LE(Math.round(sum / numChannels), i * 2);
    }
    return { audioBuffer: output, sampleRate };
  }

  throw new Error(
    `Voxtral TTS WAV: unsupported format (audioFormat=${audioFormat}, bitsPerSample=${bitsPerSample})`,
  );
}

function formatVoxtralErrorPayload(payload: unknown): string | undefined {
  const root = asObject(payload);
  const subject = asObject((root?.error) as object | undefined) ?? root;
  if (!subject) {
    return undefined;
  }
  const message =
    trimToUndefined(subject.message) ??
    trimToUndefined(subject.detail) ??
    trimToUndefined(root?.message);
  const type = trimToUndefined(subject.type);
  const code = trimToUndefined(subject.code);
  const metadata = [
    type ? `type=${type}` : undefined,
    code ? `code=${code}` : undefined,
  ]
    .filter((v): v is string => Boolean(v))
    .join(", ");
  if (message && metadata) {
    return `${truncateErrorDetail(message)} [${metadata}]`;
  }
  if (message) {
    return truncateErrorDetail(message);
  }
  if (metadata) {
    return `[${metadata}]`;
  }
  return undefined;
}

async function resolveVoxtralApiKey(params: {
  cfg: OpenClawConfig | undefined;
  providerConfig: VoxtralProviderConfig;
}): Promise<string> {
  const configuredApiKey = params.providerConfig.apiKey;
  if (configuredApiKey) {
    return configuredApiKey;
  }
  const auth = await resolveApiKeyForProvider({
    provider: "mistral",
    cfg: params.cfg,
  });
  return requireApiKey(auth, "mistral");
}

type MistralSdkError = { statusCode: number; body: string };

function isMistralSdkError(err: unknown): err is MistralSdkError {
  return (
    err != null &&
    typeof err === "object" &&
    typeof (err as MistralSdkError).statusCode === "number" &&
    typeof (err as MistralSdkError).body === "string"
  );
}

function toVoxtralSdkServerUrl(baseUrl: string): string {
  // The SDK appends /v1/audio/speech to its serverURL. Our baseUrl config
  // includes /v1 as part of the REST API path prefix, so strip the suffix.
  return baseUrl.replace(/\/v1$/, "");
}

async function voxtralTTS(params: {
  text: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  voice: string;
  responseFormat: "mp3" | "opus" | "pcm" | "wav";
  timeoutMs: number;
}): Promise<Buffer> {
  const { text, apiKey, baseUrl, model, voice, responseFormat, timeoutMs } = params;
  const client = new Mistral({ apiKey, serverURL: toVoxtralSdkServerUrl(baseUrl) });
  try {
    const response = await client.audio.speech.complete(
      {
        model,
        input: text,
        ...(voice ? { voiceId: voice } : {}),
        responseFormat: responseFormat as "mp3" | "opus" | "wav",
      },
      { timeoutMs },
    );
    // SDK returns audioData as a base64 string; decode to binary
    return Buffer.from(response.audioData, "base64");
  } catch (err) {
    if (isMistralSdkError(err)) {
      let detail: string | undefined;
      try {
        detail =
          formatVoxtralErrorPayload(JSON.parse(err.body)) ??
          truncateErrorDetail(err.body);
      } catch {
        detail = truncateErrorDetail(err.body);
      }
      throw new Error(
        `Voxtral TTS API error (${err.statusCode})${detail ? `: ${detail}` : ""}`,
        { cause: err },
      );
    }
    throw err;
  }
}

export function buildVoxtralSpeechProvider(): SpeechProviderPlugin {
  return {
    id: "voxtral",
    label: "Voxtral",
    autoSelectOrder: 15,
    models: [DEFAULT_VOXTRAL_TTS_MODEL],
    resolveConfig: ({ cfg, rawConfig }: SpeechProviderResolveConfigContext) =>
      normalizeVoxtralProviderConfig(rawConfig, cfg as OpenClawConfig | undefined),
    parseDirectiveToken,
    resolveTalkConfig: ({
      cfg,
      baseTtsConfig,
      talkProviderConfig,
    }: SpeechProviderResolveTalkConfigContext) => {
      const base = normalizeVoxtralProviderConfig(baseTtsConfig, cfg as OpenClawConfig | undefined);
      return {
        ...base,
        ...(talkProviderConfig.apiKey === undefined
          ? {}
          : {
              apiKey: normalizeResolvedSecretInputString({
                value: talkProviderConfig.apiKey,
                path: "talk.providers.voxtral.apiKey",
              }),
            }),
        ...(trimToUndefined(talkProviderConfig.baseUrl) == null
          ? {}
          : {
              baseUrl: normalizeVoxtralTtsBaseUrl(
                trimToUndefined(talkProviderConfig.baseUrl),
              ),
            }),
        ...(trimToUndefined(talkProviderConfig.modelId) == null
          ? {}
          : { model: trimToUndefined(talkProviderConfig.modelId) }),
        ...(trimToUndefined(talkProviderConfig.voiceId) == null
          ? {}
          : { voice: trimToUndefined(talkProviderConfig.voiceId) }),
      };
    },
    resolveTalkOverrides: ({ params }: SpeechProviderResolveTalkOverridesContext) => ({
      ...(trimToUndefined(params.voiceId) == null
        ? {}
        : { voice: trimToUndefined(params.voiceId) }),
      ...(trimToUndefined(params.modelId) == null
        ? {}
        : { model: trimToUndefined(params.modelId) }),
    }),
    isConfigured: ({ cfg, providerConfig }: SpeechProviderConfiguredContext) => {
      const c = cfg as OpenClawConfig | undefined;
      const config = readVoxtralProviderConfig(providerConfig, c);
      return (
        Boolean(config.apiKey) ||
        Boolean(trimToUndefined(process.env.MISTRAL_API_KEY)) ||
        hasConfiguredSecret(findVoxtralModelProviderConfig(c)?.apiKey) ||
        resolveMistralCfgAuthKind(c) === "configured"
      );
    },
    synthesizeTelephony: async (req: SpeechTelephonySynthesisRequest) => {
      const cfg = req.cfg as OpenClawConfig | undefined;
      const config = readVoxtralProviderConfig(req.providerConfig, cfg);
      const apiKey = await resolveVoxtralApiKey({ cfg, providerConfig: config });
      // Request WAV instead of PCM because:
      // 1. Voxtral's response_format=pcm returns f32le, but the telephony pipeline expects s16le.
      //    Feeding f32le directly caused completely distorted inbound greeting audio.
      // 2. The WAV header is self-describing, so decodeVoxtralWavToS16le can read the actual
      //    sample rate and bit depth rather than hardcoding assumptions, and handles stereo→mono
      //    mixing. We do the f32le→s16le conversion ourselves to avoid a second lossy step.
      const wavBuffer = await voxtralTTS({
        text: req.text,
        apiKey,
        baseUrl: config.baseUrl,
        model: config.model,
        voice: config.voice,
        responseFormat: "wav",
        timeoutMs: req.timeoutMs,
      });
      const { audioBuffer, sampleRate } = decodeVoxtralWavToS16le(wavBuffer);
      return { audioBuffer, outputFormat: "pcm", sampleRate };
    },
    synthesize: async (req: SpeechSynthesisRequest) => {
      const cfg = req.cfg as OpenClawConfig | undefined;
      const config = readVoxtralProviderConfig(req.providerConfig, cfg);
      const overrides = readVoxtralOverrides(req.providerOverrides);
      const apiKey = await resolveVoxtralApiKey({ cfg, providerConfig: config });
      const responseFormat = req.target === "voice-note" ? "opus" : "mp3";
      const audioBuffer = await voxtralTTS({
        text: req.text,
        apiKey,
        baseUrl: config.baseUrl,
        model: overrides.model ?? config.model,
        voice: overrides.voice ?? config.voice,
        responseFormat,
        timeoutMs: req.timeoutMs,
      });
      return {
        audioBuffer,
        outputFormat: responseFormat,
        fileExtension: responseFormat === "opus" ? ".opus" : ".mp3",
        voiceCompatible: req.target === "voice-note",
      };
    },
  };
}
