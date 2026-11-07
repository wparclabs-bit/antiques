import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

// The API token foundation (Phase 3, PR 3.1 — file 15 §2.3). Tokens are
// minted once in the Settings UI, shown in plaintext exactly once, and
// stored as SHA-256 hashes with a display prefix — the same discipline as
// session tokens. Scopes, not roles (ADR-0003), decide what a token may do.

export const API_TOKEN_PREFIX = "antq_v1_";

// The documented five (file 03 §3). Finance is its own gate: a token
// without finance:read never sees cost basis, valuations, comparables or
// sales.
export { API_SCOPES, isApiScope } from "@/lib/auth/api-scopes";
import type { ApiScope } from "@/lib/auth/api-scopes";
export type { ApiScope };

// One mint: the plaintext exists only in this return value — the database
// keeps the hash and the display prefix.
export function generateApiToken(): { token: string; hash: string; prefix: string } {
  const token = `${API_TOKEN_PREFIX}${randomBytes(16).toString("hex")}`;
  return { token, hash: hashApiToken(token), prefix: token.slice(0, API_TOKEN_PREFIX.length + 8) };
}

export function hashApiToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Accepts exactly `Bearer antq_v1_<32 hex>` — scheme case-sensitive by
// choice, format enforced before any database work.
export function parseBearerToken(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = /^Bearer (antq_v1_[0-9a-f]{32})$/.exec(headerValue);
  return match?.[1] ?? null;
}

export type ApiPrincipal = {
  kind: "token";
  token: { id: string; name: string; scopes: string[] };
};

// Resolves a plaintext token to a principal, or null when it is unknown,
// revoked, or expired. Stamps lastUsedAt so Settings can surface dead
// tokens (fire the stamp but never let it break authentication).
export async function tokenPrincipal(token: string): Promise<ApiPrincipal | null> {
  if (!token.startsWith(API_TOKEN_PREFIX)) return null;
  const row = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(token) },
  });
  if (!row) return null;
  if (row.revokedAt) return null;
  if (row.expiresAt && row.expiresAt < new Date()) return null;

  await prisma.apiToken
    .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {
      // The stamp is observability, not a gate.
    });

  return {
    kind: "token",
    token: { id: row.id, name: row.name, scopes: row.scopes },
  };
}

export function principalHasScope(principal: ApiPrincipal, scope: ApiScope): boolean {
  return principal.token.scopes.includes(scope);
}
