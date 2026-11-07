// The documented five scopes (file 03 §3), dependency-free by design: both
// the server (api-auth) and the CLIENT token form import this module, so no
// database code may live here. Finance is its own gate — a token without
// finance:read never sees cost basis, valuations, comparables or sales.
export const API_SCOPES = [
  "catalog:read",
  "catalog:write",
  "finance:read",
  "settings:write",
  "export:run",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export function isApiScope(value: string): value is ApiScope {
  return (API_SCOPES as readonly string[]).includes(value);
}
