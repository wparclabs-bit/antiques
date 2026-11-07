"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth/session";
import { isApiScope, type ApiScope } from "@/lib/auth/api-scopes";
import { generateApiToken } from "@/lib/auth/api-auth";

// The Settings-side token lifecycle (Phase 3, PR 3.1): mint once, list,
// revoke. One role (ADR-0003) — every Owner manages tokens; scopes decide
// what a token may do, not who may manage them.

export type TokenFormState = { error: string | null; token: string | null };

export async function mintApiToken(
  _prevState: TokenFormState,
  formData: FormData
): Promise<TokenFormState> {
  await requireOwner();

  const name = String(formData.get("name") ?? "").trim();
  const scopes = formData
    .getAll("scopes")
    .map((scope) => String(scope))
    .filter(isApiScope) as ApiScope[];

  if (name.length === 0 || name.length > 80) {
    return { error: "Give the token a name (up to 80 characters).", token: null };
  }
  if (scopes.length === 0) {
    return { error: "Pick at least one scope.", token: null };
  }

  const { token, hash, prefix } = generateApiToken();
  await prisma.apiToken.create({
    data: { name, prefix, tokenHash: hash, scopes },
  });

  revalidatePath("/family/settings");
  return { error: null, token };
}

export async function listApiTokens(): Promise<
  {
    id: string;
    name: string;
    prefix: string;
    scopes: string[];
    createdAt: Date;
    lastUsedAt: Date | null;
    revokedAt: Date | null;
  }[]
> {
  await requireOwner();
  return prisma.apiToken.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      prefix: true,
      scopes: true,
      createdAt: true,
      lastUsedAt: true,
      revokedAt: true,
    },
  });
}

export async function revokeApiToken(
  _prevState: TokenFormState,
  formData: FormData
): Promise<TokenFormState> {
  await requireOwner();

  const id = String(formData.get("id") ?? "");
  await prisma.apiToken.update({
    where: { id },
    data: { revokedAt: new Date() },
  });

  revalidatePath("/family/settings");
  return { error: null, token: null };
}
