// The sessions the user connects, as the page, the server (src/saved.ts, src/server.ts) and the code shared with the
// phone (src/pairing.ts) pass them around. All optional: callers send only the providers they mean to set.

export interface TokenFields {
  claudeToken?: string;
  /** Single-cookie form: value of `__Secure-next-auth.session-token`. */
  chatgptSessionToken?: string;
  /** Chunked form: values of `...session-token.0` / `.1`. */
  chatgptSession0?: string;
  chatgptSession1?: string;
  opencodeToken?: string;
  opencodeWorkspaceId?: string;
}

export const TOKEN_FIELDS = [
  "claudeToken",
  "chatgptSessionToken",
  "chatgptSession0",
  "chatgptSession1",
  "opencodeToken",
  "opencodeWorkspaceId",
] as const satisfies readonly (keyof TokenFields)[];

export type Provider = "claude" | "chatgpt" | "opencode";

/** What the page keeps each field under in its localStorage; the Deno version used the same names on its side. */
export const STORAGE_KEYS: Record<keyof TokenFields, string> = {
  claudeToken: "claude_session_key",
  chatgptSessionToken: "chatgpt_session_token",
  chatgptSession0: "chatgpt_session_token_0",
  chatgptSession1: "chatgpt_session_token_1",
  opencodeToken: "opencode_auth",
  opencodeWorkspaceId: "opencode_workspace_id",
};

/** The known fields of `value` that hold text, trimmed; everything else dropped. */
export function pickTokens(value: unknown): TokenFields {
  const out: TokenFields = {};
  if (!value || typeof value !== "object") return out;
  for (const field of TOKEN_FIELDS) {
    const v = (value as Record<string, unknown>)[field];
    if (typeof v === "string" && v.trim()) out[field] = v.trim();
  }
  return out;
}
