/**
 * Stub implementations of the openclaw SDK imports for use in tests.
 * These match the interfaces declared in types/openclaw-sdk.d.ts.
 */

// openclaw/plugin-sdk/speech utilities
export function asObject(value: unknown): Record<string, unknown> | undefined {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

export function trimToUndefined(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

export function truncateErrorDetail(value: string): string {
  return value.length > 200 ? `${value.slice(0, 200)}…` : value;
}

export function asFiniteNumber(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function asBoolean(value: unknown): boolean | undefined {
  if (value === true || value === "true" || value === 1) return true;
  if (value === false || value === "false" || value === 0) return false;
  return undefined;
}

// openclaw/plugin-sdk/provider-auth-runtime stubs
export type ResolvedProviderAuth =
  | { kind: "apiKey"; apiKey: string }
  | { kind: "none" };

export async function resolveApiKeyForProvider(_params: {
  provider: string;
  cfg?: unknown;
}): Promise<ResolvedProviderAuth> {
  return { kind: "none" };
}

export function requireApiKey(auth: ResolvedProviderAuth, provider: string): string {
  if (auth.kind === "apiKey") return auth.apiKey;
  throw new Error(`No API key configured for provider: ${provider}`);
}

// openclaw/plugin-sdk/secret-input stubs
export function normalizeResolvedSecretInputString(params: {
  value: unknown;
  path: string;
}): string | undefined {
  return trimToUndefined(params.value);
}

// openclaw/plugin-sdk/plugin-entry stub
export function definePluginEntry(options: unknown): unknown {
  return options;
}
