"use client";

import { useActionState } from "react";
import {
  mintApiToken,
  revokeApiToken,
  type TokenFormState,
} from "@/lib/auth/api-tokens";
import { API_SCOPES } from "@/lib/auth/api-scopes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const mintInitial: TokenFormState = { error: null, token: null };
const revokeInitial: TokenFormState = { error: null, token: null };

const SCOPE_LABELS: Record<string, string> = {
  "catalog:read": "Read the catalog",
  "catalog:write": "Change pieces and photos",
  "finance:read": "See prices and valuations",
  "settings:write": "Change settings",
  "export:run": "Download export bundles",
};

export function MintApiTokenForm() {
  const [state, formAction, pending] = useActionState(mintApiToken, mintInitial);

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="token-name">Token name</Label>
          <Input id="token-name" name="name" placeholder="e.g. Family laptop" required maxLength={80} />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">What it may do</legend>
          {API_SCOPES.map((scope) => (
            <label key={scope} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="scopes"
                value={scope}
                defaultChecked={scope === "catalog:read"}
              />
              <span>
                <code className="text-xs">{scope}</code>
                <span className="text-muted-foreground"> — {SCOPE_LABELS[scope]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {state.error ? (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        ) : null}
        {state.token ? (
          <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
            <p className="font-medium">Copy it now — this is shown only once:</p>
            <code className="mt-1 block break-all font-mono">{state.token}</code>
            <p className="mt-1 text-xs text-muted-foreground">
              Only a hash is stored; losing this means minting a new token.
            </p>
          </div>
        ) : null}
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? "Minting…" : "Mint token"}
        </Button>
      </form>
    </div>
  );
}

export type ApiTokenRow = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

export function ApiTokenList({ tokens }: { tokens: ApiTokenRow[] }) {
  const [state, formAction, pending] = useActionState(
    revokeApiToken,
    revokeInitial
  );

  if (tokens.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No tokens minted yet.</p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {tokens.map((token) => (
        <div key={token.id} className="rounded-md border p-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">
                {token.name}{" "}
                {token.revokedAt ? (
                  <span className="text-muted-foreground">(revoked)</span>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">
                <code>{token.prefix}…</code> · {token.scopes.join(", ")}
                {token.lastUsedAt
                  ? ` · last used ${token.lastUsedAt.toLocaleDateString("en-GB")}`
                  : " · never used"}
              </p>
            </div>
            {!token.revokedAt ? (
              <form action={formAction}>
                <input type="hidden" name="id" value={token.id} />
                <Button type="submit" variant="outline" size="sm" disabled={pending}>
                  Revoke
                </Button>
              </form>
            ) : null}
          </div>
          {state.error ? (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}
