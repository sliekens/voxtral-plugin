import { describe, it, expect } from "vitest";
import { decodeVoxtralWavToS16le } from "../src/speech-provider.js";
import { buildVoxtralSpeechProvider } from "../src/speech-provider.js";
import { buildVoxtralTranscriptionProvider } from "../src/transcription-provider.js";

describe("buildVoxtralSpeechProvider", () => {
  it("has correct provider id and label", () => {
    const provider = buildVoxtralSpeechProvider();
    expect(provider.id).toBe("voxtral");
    expect(provider.label).toBe("Voxtral");
  });

  it("lists the default TTS model", () => {
    const provider = buildVoxtralSpeechProvider();
    expect(provider.models).toContain("voxtral-mini-tts-2603");
  });

  it("reports not configured when no API key is set", () => {
    const provider = buildVoxtralSpeechProvider();
    const configured = provider.isConfigured({
      cfg: {},
      providerConfig: {},
      timeoutMs: 5000,
    });
    expect(configured).toBe(false);
  });

  it("reports configured when providerConfig has apiKey", () => {
    const provider = buildVoxtralSpeechProvider();
    const configured = provider.isConfigured({
      cfg: {},
      providerConfig: { apiKey: "test-key" },
      timeoutMs: 5000,
    });
    expect(configured).toBe(true);
  });

  it("resolves config with defaults", () => {
    const provider = buildVoxtralSpeechProvider();
    const config = provider.resolveConfig?.({
      cfg: {} as never,
      rawConfig: {},
      timeoutMs: 5000,
    });
    expect(config).toBeDefined();
    expect(config?.model).toBe("voxtral-mini-tts-2603");
    expect(config?.baseUrl).toBe("https://api.mistral.ai/v1");
  });

  it("parses voxtral_voice directive token", () => {
    const provider = buildVoxtralSpeechProvider();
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
    const provider = buildVoxtralSpeechProvider();
    const result = provider.parseDirectiveToken?.({
      key: "voxtral_model",
      value: "voxtral-large-tts",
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
    expect(result?.overrides?.model).toBe("voxtral-large-tts");
  });

  it("does not handle unknown directive tokens", () => {
    const provider = buildVoxtralSpeechProvider();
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

describe("buildVoxtralTranscriptionProvider", () => {
  it("has correct provider id and label", () => {
    const provider = buildVoxtralTranscriptionProvider();
    expect(provider.id).toBe("voxtral");
    expect(provider.label).toBe("Voxtral STT");
  });

  it("includes voxtral-stt alias", () => {
    const provider = buildVoxtralTranscriptionProvider();
    expect(provider.aliases).toContain("voxtral-stt");
  });

  it("reports not configured when no API key is set", () => {
    const provider = buildVoxtralTranscriptionProvider();
    const configured = provider.isConfigured({
      cfg: {},
      providerConfig: {},
    });
    expect(configured).toBe(false);
  });

  it("reports configured when providerConfig has apiKey", () => {
    const provider = buildVoxtralTranscriptionProvider();
    const configured = provider.isConfigured({
      cfg: {},
      providerConfig: { apiKey: "test-key" },
    });
    expect(configured).toBe(true);
  });

  it("resolves config with defaults", () => {
    const provider = buildVoxtralTranscriptionProvider();
    const config = provider.resolveConfig?.({
      cfg: {} as never,
      rawConfig: {},
    });
    expect(config).toBeDefined();
    expect(config?.model).toBe("voxtral-mini-stt-2603");
    expect(config?.baseUrl).toBe("https://api.mistral.ai/v1");
  });

  it("creates a session object synchronously", () => {
    const provider = buildVoxtralTranscriptionProvider();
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
    const provider = buildVoxtralTranscriptionProvider();
    const session = provider.createSession({
      providerConfig: { apiKey: "test-key" },
    });
    expect(session.isConnected()).toBe(false);
  });

  it("session disconnects after close", () => {
    const provider = buildVoxtralTranscriptionProvider();
    const session = provider.createSession({
      providerConfig: { apiKey: "test-key" },
    });
    // Simulate connected state by directly testing close behavior
    session.close();
    expect(session.isConnected()).toBe(false);
  });
});

describe("decodeVoxtralWavToS16le", () => {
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
    const { audioBuffer, sampleRate } = decodeVoxtralWavToS16le(wav);
    expect(sampleRate).toBe(24000);
    expect(audioBuffer.readInt16LE(0)).toBe(1000);
    expect(audioBuffer.readInt16LE(2)).toBe(-1000);
  });

  it("mixes stereo s16le to mono", () => {
    const samples = Buffer.alloc(8);
    samples.writeInt16LE(2000, 0); // L ch frame 0
    samples.writeInt16LE(0, 2); // R ch frame 0  → mono = 1000
    samples.writeInt16LE(-2000, 4); // L ch frame 1
    samples.writeInt16LE(0, 6); // R ch frame 1  → mono = -1000
    const wav = buildWavBuffer({
      audioFormat: 1,
      numChannels: 2,
      sampleRate: 44100,
      bitsPerSample: 16,
      pcmData: samples,
    });
    const { audioBuffer, sampleRate } = decodeVoxtralWavToS16le(wav);
    expect(sampleRate).toBe(44100);
    expect(audioBuffer.length).toBe(4); // 2 mono frames
    expect(audioBuffer.readInt16LE(0)).toBe(1000);
    expect(audioBuffer.readInt16LE(2)).toBe(-1000);
  });

  it("converts mono f32le to s16le", () => {
    const samples = Buffer.alloc(8);
    samples.writeFloatLE(0.5, 0); // frame 0 → ~16383
    samples.writeFloatLE(-0.5, 4); // frame 1 → ~-16383
    const wav = buildWavBuffer({
      audioFormat: 3,
      numChannels: 1,
      sampleRate: 22050,
      bitsPerSample: 32,
      pcmData: samples,
    });
    const { audioBuffer, sampleRate } = decodeVoxtralWavToS16le(wav);
    expect(sampleRate).toBe(22050);
    expect(audioBuffer.length).toBe(4);
    expect(audioBuffer.readInt16LE(0)).toBeGreaterThan(16000);
    expect(audioBuffer.readInt16LE(2)).toBeLessThan(-16000);
  });

  it("throws on invalid RIFF header", () => {
    const bad = Buffer.from("NOTAWAFILE0000000000", "ascii");
    expect(() => decodeVoxtralWavToS16le(bad)).toThrow();
  });
});
