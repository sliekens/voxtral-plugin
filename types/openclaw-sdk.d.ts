declare module "openclaw/plugin-sdk/plugin-entry" {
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

  export type PluginLogger = {
    debug?: (message: string) => void;
    info: (message: string) => void;
    warn: (message: string) => void;
    error: (message: string) => void;
  };

  export type OpenClawPluginApi = {
    config?: OpenClawConfig;
    logger: PluginLogger;
    registerSpeechProvider: (
      provider: import("openclaw/plugin-sdk/speech").SpeechProviderPlugin,
    ) => void;
    registerRealtimeTranscriptionProvider: (
      provider: import("openclaw/plugin-sdk/realtime-transcription").RealtimeTranscriptionProviderPlugin,
    ) => void;
  };

  export type OpenClawPluginDefinition = {
    id: string;
    name: string;
    description: string;
    register: (api: OpenClawPluginApi) => void;
  };

  export function definePluginEntry<T extends OpenClawPluginDefinition>(entry: T): T;
}

declare module "openclaw/plugin-sdk/provider-auth-runtime" {
  import type { OpenClawConfig } from "openclaw/plugin-sdk/plugin-entry";

  export type ResolvedProviderAuth = {
    apiKey?: string;
    [key: string]: unknown;
  };

  export function resolveApiKeyForProvider(params: {
    provider: string;
    cfg?: OpenClawConfig;
  }): Promise<ResolvedProviderAuth>;

  export function requireApiKey(auth: ResolvedProviderAuth, provider: string): string;
}

declare module "openclaw/plugin-sdk/secret-input" {
  export function normalizeResolvedSecretInputString(params: {
    value: unknown;
    path: string;
  }): string | undefined;
}

declare module "openclaw/plugin-sdk/speech" {
  import type { OpenClawConfig } from "openclaw/plugin-sdk/plugin-entry";

  export type SpeechProviderId = string;
  export type SpeechSynthesisTarget = "audio-file" | "voice-note" | "telephony";
  export type SpeechProviderConfig = Record<string, unknown>;
  export type SpeechProviderOverrides = Record<string, unknown>;
  export type TalkProviderConfig = Record<string, unknown>;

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

  export type SpeechDirectiveTokenParseContext = {
    key: string;
    value: string;
    policy: SpeechModelOverridePolicy;
    selectedProvider?: SpeechProviderId;
    providerConfig?: SpeechProviderConfig;
    currentOverrides?: SpeechProviderOverrides;
  };

  export type SpeechDirectiveTokenParseResult = {
    handled: boolean;
    overrides?: SpeechProviderOverrides;
    warnings?: string[];
  };

  export type SpeechProviderResolveConfigContext = {
    cfg: OpenClawConfig;
    rawConfig: Record<string, unknown>;
    timeoutMs: number;
  };

  export type SpeechProviderResolveTalkConfigContext = {
    cfg: OpenClawConfig;
    baseTtsConfig: Record<string, unknown>;
    talkProviderConfig: TalkProviderConfig;
    timeoutMs: number;
  };

  export type SpeechProviderResolveTalkOverridesContext = {
    talkProviderConfig: TalkProviderConfig;
    params: Record<string, unknown>;
  };

  export type SpeechProviderConfiguredContext = {
    cfg?: OpenClawConfig;
    providerConfig: SpeechProviderConfig;
    timeoutMs: number;
  };

  export type SpeechSynthesisRequest = {
    text: string;
    cfg: OpenClawConfig;
    providerConfig: SpeechProviderConfig;
    target: SpeechSynthesisTarget;
    providerOverrides?: SpeechProviderOverrides;
    timeoutMs: number;
    signal?: AbortSignal;
  };

  export type SpeechSynthesisResult = {
    audioBuffer: Buffer;
    outputFormat: string;
    fileExtension: string;
    voiceCompatible: boolean;
  };

  export type SpeechTelephonySynthesisRequest = Omit<SpeechSynthesisRequest, "target">;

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
    cfg?: OpenClawConfig;
    providerConfig?: SpeechProviderConfig;
    apiKey?: string;
    baseUrl?: string;
    timeoutMs?: number;
  };

  export type SpeechProviderPlugin = {
    id: SpeechProviderId;
    label: string;
    aliases?: string[];
    autoSelectOrder?: number;
    defaultTimeoutMs?: number;
    defaultModel?: string;
    models?: readonly string[];
    voices?: readonly string[];
    resolveConfig?: (ctx: SpeechProviderResolveConfigContext) => SpeechProviderConfig;
    parseDirectiveToken?: (
      ctx: SpeechDirectiveTokenParseContext,
    ) => SpeechDirectiveTokenParseResult;
    resolveTalkConfig?: (ctx: SpeechProviderResolveTalkConfigContext) => SpeechProviderConfig;
    resolveTalkOverrides?: (
      ctx: SpeechProviderResolveTalkOverridesContext,
    ) => SpeechProviderConfig | undefined;
    isConfigured: (ctx: SpeechProviderConfiguredContext) => boolean;
    isConfiguredAsync?: (ctx: SpeechProviderConfiguredContext) => Promise<boolean>;
    synthesize: (req: SpeechSynthesisRequest) => Promise<SpeechSynthesisResult>;
    synthesizeTelephony?: (
      req: SpeechTelephonySynthesisRequest,
    ) => Promise<SpeechTelephonySynthesisResult>;
    listVoices?: (req: SpeechListVoicesRequest) => Promise<SpeechVoiceOption[]>;
  };

  export function asObject(value: unknown): Record<string, unknown> | undefined;
  export function trimToUndefined(value: unknown): string | undefined;
  export function truncateErrorDetail(value: string): string;
}

declare module "openclaw/plugin-sdk/realtime-transcription" {
  import type { OpenClawConfig } from "openclaw/plugin-sdk/plugin-entry";

  export type RealtimeTranscriptionProviderId = string;
  export type RealtimeTranscriptionProviderConfig = Record<string, unknown>;

  export type RealtimeTranscriptionSessionCallbacks = {
    assertCurrent?: () => void;
    onPartial?: (partial: string) => void;
    onTranscript?: (transcript: string) => void;
    onSpeechStart?: () => void;
    onError?: (error: Error) => void;
    onClose?: () => void;
  };

  export type RealtimeTranscriptionSession = {
    connect(): Promise<void>;
    sendAudio(audio: Buffer): void;
    close(): void;
    isConnected(): boolean;
  };

  export type RealtimeTranscriptionProviderResolveConfigContext = {
    cfg: OpenClawConfig;
    rawConfig: RealtimeTranscriptionProviderConfig;
    requestedModel?: string;
  };

  export type RealtimeTranscriptionProviderConfiguredContext = {
    cfg?: OpenClawConfig;
    providerConfig: RealtimeTranscriptionProviderConfig;
    selectedExplicitly?: boolean;
  };

  export type RealtimeTranscriptionSessionCreateRequest =
    RealtimeTranscriptionSessionCallbacks & {
      cfg?: OpenClawConfig;
      providerConfig: RealtimeTranscriptionProviderConfig;
    };

  export type RealtimeTranscriptionProviderPlugin = {
    id: RealtimeTranscriptionProviderId;
    label: string;
    local?: boolean;
    apiKeyRequired?: true;
    aliases?: string[];
    defaultModel?: string;
    models?: readonly string[];
    autoSelectOrder?: number;
    resolveConfig?: (
      ctx: RealtimeTranscriptionProviderResolveConfigContext,
    ) => RealtimeTranscriptionProviderConfig;
    isConfigured: (ctx: RealtimeTranscriptionProviderConfiguredContext) => boolean;
    isConfiguredAsync?: (
      ctx: RealtimeTranscriptionProviderConfiguredContext,
    ) => Promise<boolean>;
    createSession: (
      req: RealtimeTranscriptionSessionCreateRequest,
    ) => RealtimeTranscriptionSession;
  };
}
