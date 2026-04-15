/**
 * Ambient type declarations for the openclaw plugin SDK.
 *
 * At runtime openclaw resolves these imports via a jiti alias;
 * these declarations give TypeScript the type information it needs
 * during development without requiring openclaw to be installed.
 */

declare module "openclaw/plugin-sdk/config-runtime" {
  /** Opaque openclaw configuration object passed through provider callbacks. */
  export type OpenClawConfig = {
    models?: {
      providers?: Record<string, unknown>;
    };
    auth?: {
      order?: Record<string, unknown>;
      profiles?: Record<string, unknown>;
    };
    [key: string]: unknown;
  };
}

declare module "openclaw/plugin-sdk/plugin-entry" {
  /** Context passed to plugin.register(api). */
  export type OpenClawPluginApi = {
    registerSpeechProvider(provider: SpeechProviderPlugin): void;
    registerRealtimeTranscriptionProvider(
      provider: RealtimeTranscriptionProviderPlugin,
    ): void;
  };

  import type {
    SpeechProviderPlugin,
  } from "openclaw/plugin-sdk/speech";
  import type {
    RealtimeTranscriptionProviderPlugin,
  } from "openclaw/plugin-sdk/realtime-transcription";

  export function definePluginEntry(options: {
    id: string;
    name: string;
    description: string;
    register(api: OpenClawPluginApi): void;
  }): unknown;
}

declare module "openclaw/plugin-sdk/speech" {
  /** Opaque config blob for a speech provider. */
  export type SpeechProviderConfig = Record<string, unknown>;

  /** Opaque overrides blob for directive tokens. */
  export type SpeechProviderOverrides = Record<string, unknown>;

  export type SpeechSynthesisTarget = "audio-file" | "voice-note";

  export type SpeechModelOverridePolicy = {
    enabled: boolean;
    allowText: boolean;
    allowProvider: boolean;
    allowVoice: boolean;
    allowModelId: boolean;
    allowVoiceSettings: boolean;
    allowNormalization: boolean;
    allowSeed: boolean;
  };

  export type SpeechProviderConfiguredContext = {
    cfg?: unknown;
    providerConfig: SpeechProviderConfig;
    timeoutMs: number;
  };

  export type SpeechProviderResolveConfigContext = {
    cfg: unknown;
    rawConfig: Record<string, unknown>;
    timeoutMs: number;
  };

  export type SpeechProviderResolveTalkConfigContext = {
    cfg: unknown;
    baseTtsConfig: Record<string, unknown>;
    talkProviderConfig: Record<string, unknown>;
    timeoutMs: number;
  };

  export type SpeechProviderResolveTalkOverridesContext = {
    talkProviderConfig: Record<string, unknown>;
    params: Record<string, unknown>;
  };

  export type SpeechDirectiveTokenParseContext = {
    key: string;
    value: string;
    policy: SpeechModelOverridePolicy;
    providerConfig?: SpeechProviderConfig;
    currentOverrides?: SpeechProviderOverrides;
  };

  export type SpeechDirectiveTokenParseResult = {
    handled: boolean;
    overrides?: SpeechProviderOverrides;
    warnings?: string[];
  };

  export type SpeechSynthesisRequest = {
    text: string;
    cfg: unknown;
    providerConfig: SpeechProviderConfig;
    target: SpeechSynthesisTarget;
    providerOverrides?: SpeechProviderOverrides;
    timeoutMs: number;
  };

  export type SpeechSynthesisResult = {
    audioBuffer: Buffer;
    outputFormat: string;
    fileExtension: string;
    voiceCompatible: boolean;
  };

  export type SpeechTelephonySynthesisRequest = {
    text: string;
    cfg: unknown;
    providerConfig: SpeechProviderConfig;
    timeoutMs: number;
  };

  export type SpeechTelephonySynthesisResult = {
    audioBuffer: Buffer;
    outputFormat: string;
    sampleRate: number;
  };

  export type SpeechVoiceOption = {
    id: string;
    name?: string;
    category?: string;
    description?: string;
    locale?: string;
    gender?: string;
    personalities?: string[];
  };

  export type SpeechListVoicesRequest = {
    cfg?: unknown;
    providerConfig?: SpeechProviderConfig;
    apiKey?: string;
    baseUrl?: string;
  };

  export type SpeechProviderPlugin = {
    id: string;
    label: string;
    aliases?: string[];
    autoSelectOrder?: number;
    models?: readonly string[];
    voices?: readonly string[];
    resolveConfig?: (ctx: SpeechProviderResolveConfigContext) => SpeechProviderConfig;
    parseDirectiveToken?: (
      ctx: SpeechDirectiveTokenParseContext,
    ) => SpeechDirectiveTokenParseResult;
    resolveTalkConfig?: (
      ctx: SpeechProviderResolveTalkConfigContext,
    ) => SpeechProviderConfig;
    resolveTalkOverrides?: (
      ctx: SpeechProviderResolveTalkOverridesContext,
    ) => SpeechProviderConfig | undefined;
    isConfigured: (ctx: SpeechProviderConfiguredContext) => boolean;
    synthesize: (req: SpeechSynthesisRequest) => Promise<SpeechSynthesisResult>;
    synthesizeTelephony?: (
      req: SpeechTelephonySynthesisRequest,
    ) => Promise<SpeechTelephonySynthesisResult>;
    listVoices?: (req: SpeechListVoicesRequest) => Promise<SpeechVoiceOption[]>;
  };

  /** Returns value if it is a non-null, non-array object; otherwise undefined. */
  export function asObject(value: unknown): Record<string, unknown> | undefined;
  /** Trims a string and returns undefined if the result is empty. */
  export function trimToUndefined(value: unknown): string | undefined;
  /** Truncates an error detail string to a safe display length. */
  export function truncateErrorDetail(value: string): string;
  /** Returns value if it is a finite number; otherwise undefined. */
  export function asFiniteNumber(value: unknown): number | undefined;
  /** Returns value coerced to boolean; undefined if unrecognized. */
  export function asBoolean(value: unknown): boolean | undefined;
}

declare module "openclaw/plugin-sdk/realtime-transcription" {
  /** Opaque config blob for a realtime-transcription provider. */
  export type RealtimeTranscriptionProviderConfig = Record<string, unknown>;

  export type RealtimeTranscriptionProviderResolveConfigContext = {
    cfg: unknown;
    rawConfig: RealtimeTranscriptionProviderConfig;
  };

  export type RealtimeTranscriptionProviderConfiguredContext = {
    cfg?: unknown;
    providerConfig: RealtimeTranscriptionProviderConfig;
  };

  export type RealtimeTranscriptionSessionCallbacks = {
    onPartial?: (partial: string) => void;
    onTranscript?: (transcript: string) => void;
    onSpeechStart?: () => void;
    onError?: (error: Error) => void;
  };

  export type RealtimeTranscriptionSessionCreateRequest =
    RealtimeTranscriptionSessionCallbacks & {
      providerConfig: RealtimeTranscriptionProviderConfig;
    };

  export type RealtimeTranscriptionSession = {
    connect(): Promise<void>;
    sendAudio(audio: Buffer): void;
    close(): void;
    isConnected(): boolean;
  };

  export type RealtimeTranscriptionProviderPlugin = {
    id: string;
    label: string;
    aliases?: string[];
    autoSelectOrder?: number;
    resolveConfig?: (
      ctx: RealtimeTranscriptionProviderResolveConfigContext,
    ) => RealtimeTranscriptionProviderConfig;
    isConfigured: (ctx: RealtimeTranscriptionProviderConfiguredContext) => boolean;
    createSession: (
      req: RealtimeTranscriptionSessionCreateRequest,
    ) => RealtimeTranscriptionSession;
  };
}

declare module "openclaw/plugin-sdk/provider-auth-runtime" {
  export type ResolvedProviderAuth =
    | { kind: "apiKey"; apiKey: string }
    | { kind: "none" };

  export function resolveApiKeyForProvider(params: {
    provider: string;
    cfg?: unknown;
  }): Promise<ResolvedProviderAuth>;

  export function requireApiKey(auth: ResolvedProviderAuth, provider: string): string;
}

declare module "openclaw/plugin-sdk/secret-input" {
  export type SecretInput = string | { secretRef: string } | undefined;

  export function normalizeResolvedSecretInputString(params: {
    value: unknown;
    path: string;
  }): string | undefined;
}
