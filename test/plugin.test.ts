import { describe, it, expect } from "vitest";
import { decodeMistralWavToS16le } from "../src/speech-provider.js";
import { buildMistralSpeechProvider } from "../src/speech-provider.js";
import { buildMistralTranscriptionProvider } from "../src/transcription-provider.js";

describe("buildMistralSpeechProvider", () => {
  it("has correct provider id and label", () => {
    const provider = buildMistralSpeechProvider();
    expect(provider.id).toBe("voxtral");
    expect(provider.label).toBe("Voxtral");
  });

  it("lists the supported TTS models and default", () => {
    const provider = buildMistralSpeechProvider();
    expect(provider.defaultModel).toBe("voxtral-mini-tts-3-1");
    expect(provider.models).toEqual([
      "voxtral-mini-tts-3-1",
      "voxtral-mini-tts-3-0",
      "voxtral-mini-tts-2603",
    ]);
  });

  it("reports configured asynchronously when providerConfig has apiKey", async () => {
    const provider = buildMistralSpeechProvider();
    const configured = await provider.isConfiguredAsync?.({
      cfg: {},
      providerConfig: { apiKey: "test-key" },
      timeoutMs: 5000,
    });
    expect(configured).toBe(true);
  });

  it("reports configured when Mistral auth is available", () => {
    const provider = buildMistralSpeechProvider();
    const configured = provider.isConfigured({
      cfg: {
        auth: {
          order: {
            mistral: ["default"],
          },
        },
      },
      providerConfig: {},
      timeoutMs: 5000,
    });
    expect(configured).toBe(true);
  });

  it("reports configured when providerConfig has apiKey", () => {
    const provider = buildMistralSpeechProvider();
    const configured = provider.isConfigured({
      cfg: {},
      providerConfig: { apiKey: "test-key" },
      timeoutMs: 5000,
    });
    expect(configured).toBe(true);
  });

  it("resolves config with defaults", () => {
    const provider = buildMistralSpeechProvider();
    const config = provider.resolveConfig?.({
      cfg: {} as never,
      rawConfig: {},
      timeoutMs: 5000,
    });
    expect(config).toBeDefined();
    expect(config?.model).toBe("voxtral-mini-tts-3-1");
    expect(config?.baseUrl).toBe("https://api.mistral.ai/v1");
  });

  it("parses voxtral_voice directive token", () => {
    const provider = buildMistralSpeechProvider();
    const result = provider.parseDirectiveToken?.({
      key: "voxtral_voice",
      value: "nova",
      policy: {
        enabled: true,
        allowText: true,
        allowProvider: true,
        allowVoice: true,
        allowModelId: true,
        allowVoiceSettings: true,
        allowNormalization: true,
        allowSeed: true,
      },
    });
    expect(result?.handled).toBe(true);
    expect(result?.overrides?.voice).toBe("nova");
  });

  it("parses voxtral_model directive token", () => {
    const provider = buildMistralSpeechProvider();
    const result = provider.parseDirectiveToken?.({
      key: "voxtral_model",
      value: "voxtral-mini-tts-3-0",
      policy: {
        enabled: true,
        allowText: true,
        allowProvider: true,
        allowVoice: true,
        allowModelId: true,
        allowVoiceSettings: true,
        allowNormalization: true,
        allowSeed: true,
      },
    });
    expect(result?.handled).toBe(true);
    expect(result?.overrides?.model).toBe("voxtral-mini-tts-3-0");
  });

  it("does not handle unknown directive tokens", () => {
    const provider = buildMistralSpeechProvider();
    const result = provider.parseDirectiveToken?.({
      key: "unknown_key",
      value: "value",
      policy: {
        enabled: true,
        allowText: true,
        allowProvider: true,
        allowVoice: true,
        allowModelId: true,
        allowVoiceSettings: true,
        allowNormalization: true,
        allowSeed: true,
      },
    });
    expect(result?.handled).toBe(false);
  });
});

describe("buildMistralTranscriptionProvider", () => {
  it("has correct provider id and label", () => {
    const provider = buildMistralTranscriptionProvider();
    expect(provider.id).toBe("voxtral");
    expect(provider.label).toBe("Voxtral STT");
  });

  it("reports configured when Mistral auth is available", () => {
    const provider = buildMistralTranscriptionProvider();
    const configured = provider.isConfigured({
      cfg: {
        auth: {
          order: {
            mistral: ["default"],
          },
        },
      },
      providerConfig: {},
    });
    expect(configured).toBe(true);
  });

  it("reports configured when providerConfig has apiKey", () => {
    const provider = buildMistralTranscriptionProvider();
    const configured = provider.isConfigured({
      cfg: {},
      providerConfig: { apiKey: "test-key" },
    });
    expect(configured).toBe(true);
  });

  it("lists the supported realtime STT models and default", () => {
    const provider = buildMistralTranscriptionProvider();
    expect(provider.defaultModel).toBe("voxtral-mini-transcribe-realtime-3-1");
    expect(provider.models).toEqual([
      "voxtral-mini-transcribe-realtime-3-1",
      "voxtral-mini-transcribe-realtime-3-0",
      "voxtral-mini-transcribe-realtime-2602",
    ]);
  });

  it("reports configured asynchronously when providerConfig has apiKey", async () => {
    const provider = buildMistralTranscriptionProvider();
    const configured = await provider.isConfiguredAsync?.({
      cfg: {},
      providerConfig: { apiKey: "test-key" },
    });
    expect(configured).toBe(true);
  });

  it("resolves config with defaults", () => {
    const provider = buildMistralTranscriptionProvider();
    const config = provider.resolveConfig?.({
      cfg: {} as never,
      rawConfig: {},
    });
    expect(config).toBeDefined();
    expect(config?.model).toBe("voxtral-mini-transcribe-realtime-3-1");
    expect(config?.baseUrl).toBe("https://api.mistral.ai/v1");
  });

  it("prefers requestedModel over configured STT model", () => {
    const provider = buildMistralTranscriptionProvider();
    const config = provider.resolveConfig?.({
      cfg: {} as never,
      rawConfig: { model: "voxtral-mini-transcribe-realtime-3-0" },
      requestedModel: "voxtral-mini-transcribe-realtime-3-1",
    });
    expect(config?.model).toBe("voxtral-mini-transcribe-realtime-3-1");
  });

  it("creates a session object synchronously", () => {
    const provider = buildMistralTranscriptionProvider();
    const session = provider.createSession({
      providerConfig: { apiKey: "test-key" },
    });
    expect(session).toBeDefined();
    expect(typeof session.connect).toBe("function");
    expect(typeof session.sendAudio).toBe("function");
    expect(typeof session.close).toBe("function");
    expect(typeof session.isConnected).toBe("function");
  });

  it("session starts disconnected", () => {
    const provider = buildMistralTranscriptionProvider();
    const session = provider.createSession({
      providerConfig: { apiKey: "test-key" },
    });
    expect(session.isConnected()).toBe(false);
  });

  it("session disconnects after close", () => {
    const provider = buildMistralTranscriptionProvider();
    const session = provider.createSession({
      providerConfig: { apiKey: "test-key" },
    });
    session.close();
    expect(session.isConnected()).toBe(false);
  });
});

describe("decodeMistralWavToS16le", () => {
  function buildWavBuffer(params: {
    audioFormat: number;
    numChannels: number;
    sampleRate: number;
    bitsPerSample: number;
    pcmData: Buffer;
  }): Buffer {
    const { audioFormat, numChannels, sampleRate, bitsPerSample, pcmData } = params;
    const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const header = Buffer.alloc(44);
    header.write("RIFF", 0, "ascii");
    header.writeUInt32LE(36 + pcmData.length, 4);
    header.write("WAVE", 8, "ascii");
    header.write("fmt ", 12, "ascii");
    header.writeUInt32LE(16, 16); // chunk size
    header.writeUInt16LE(audioFormat, 20);
    header.writeUInt16LE(numChannels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitsPerSample, 34);
    header.write("data", 36, "ascii");
    header.writeUInt32LE(pcmData.length, 40);
    return Buffer.concat([header, pcmData]);
  }

  it("decodes mono s16le WAV unchanged", () => {
    const samples = Buffer.alloc(4);
    samples.writeInt16LE(1000, 0);
    samples.writeInt16LE(-1000, 2);
    const wav = buildWavBuffer({
      audioFormat: 1,
      numChannels: 1,
      sampleRate: 24000,
      bitsPerSample: 16,
      pcmData: samples,
    });
    const { audioBuffer, sampleRate } = decodeMistralWavToS16le(wav);
    expect(sampleRate).toBe(24000);
    expect(audioBuffer.readInt16LE(0)).toBe(1000);
    expect(audioBuffer.readInt16LE(2)).toBe(-1000);
  });

  it("mixes stereo s16le to mono", () => {
    const samples = Buffer.alloc(8);
    samples.writeInt16LE(2000, 0); // L ch frame 0
    samples.writeInt16LE(0, 2);    // R ch frame 0  → mono = 1000
    samples.writeInt16LE(-2000, 4); // L ch frame 1
    samples.writeInt16LE(0, 6);    // R ch frame 1  → mono = -1000
    const wav = buildWavBuffer({
      audioFormat: 1,
      numChannels: 2,
      sampleRate: 44100,
      bitsPerSample: 16,
      pcmData: samples,
    });
    const { audioBuffer, sampleRate } = decodeMistralWavToS16le(wav);
    expect(sampleRate).toBe(44100);
    expect(audioBuffer.length).toBe(4); // 2 mono frames
    expect(audioBuffer.readInt16LE(0)).toBe(1000);
    expect(audioBuffer.readInt16LE(2)).toBe(-1000);
  });

  it("converts mono f32le to s16le", () => {
    const samples = Buffer.alloc(8);
    samples.writeFloatLE(0.5, 0);  // frame 0 → ~16383
    samples.writeFloatLE(-0.5, 4); // frame 1 → ~-16383
    const wav = buildWavBuffer({
      audioFormat: 3,
      numChannels: 1,
      sampleRate: 22050,
      bitsPerSample: 32,
      pcmData: samples,
    });
    const { audioBuffer, sampleRate } = decodeMistralWavToS16le(wav);
    expect(sampleRate).toBe(22050);
    expect(audioBuffer.length).toBe(4);
    expect(audioBuffer.readInt16LE(0)).toBeGreaterThan(16000);
    expect(audioBuffer.readInt16LE(2)).toBeLessThan(-16000);
  });

  it("throws on invalid RIFF header", () => {
    const bad = Buffer.from("NOTAWAFILE0000000000", "ascii");
    expect(() => decodeMistralWavToS16le(bad)).toThrow();
  });
});
