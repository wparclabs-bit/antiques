import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { revalidateItemPages } from "@/lib/revalidate";
import { auditWrite } from "@/lib/api/audit";
import { parseWireDate } from "@/lib/api/wire";
import { ValidationError } from "@/lib/catalog/errors";
import type { Principal } from "@/lib/catalog/service";

// The posting-log write (Phase 4, PR 4.4 — extracted from the action).
// The log records wherever the family actually posted: platform free text
// (≤60), the 14-hour future slack (the family records from Indonesia,
// UTC+7), the link rules, notes ≤200. Scope catalog:write per the matrix.
// Tokens audit; the cockpit's action never did.

export type AuditContext = { requestId?: string | null; ip?: string | null };

const MAX_PLATFORM_LENGTH = 60;
const MAX_TEXT_LENGTH = 200;
const MAX_URL_LENGTH = 500;
// The family records from Indonesia (UTC+7) — see the sales module's note:
// a post date may sit up to 14 hours in the future without being a typo.
const FUTURE_DATE_SLACK_MS = 14 * 60 * 60 * 1000;

function assertCatalogWrite(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("catalog:write")) {
    throw new ForbiddenError("This token lacks the catalog:write scope.");
  }
}

export type SocialPostWire = {
  id: string;
  itemId: string;
  platform: string;
  postedOn: Date;
  url: string | null;
  notes: string | null;
};

export async function recordPostingLog(
  principal: Principal,
  itemId: string,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<SocialPostWire | null> {
  assertCatalogWrite(principal);

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) return null;

  const fieldErrors: Record<string, string> = {};

  const platform = typeof input.platform === "string" ? input.platform.trim() : "";
  if (!platform || platform.length > MAX_PLATFORM_LENGTH) {
    fieldErrors.platform = "Enter where this was posted (e.g. Instagram).";
  }

  const postedOn = parseWireDate(input.postedOn);
  if (!postedOn) {
    fieldErrors.postedOn = "Enter the date this was posted (YYYY-MM-DD or an ISO instant).";
  } else if (postedOn.getTime() > Date.now() + FUTURE_DATE_SLACK_MS) {
    fieldErrors.postedOn = "The posting date cannot be in the future.";
  }

  const url = typeof input.url === "string" ? input.url.trim() : "";
  // The host is required: "https://" alone is a typo, not a link.
  if (url && (!/^https?:\/\/\S+$/.test(url) || url.length > MAX_URL_LENGTH)) {
    fieldErrors.url = "The link must start with http:// or https://.";
  }

  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  if (notes.length > MAX_TEXT_LENGTH) {
    fieldErrors.notes = "Notes are limited to 200 characters.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; "),
      fieldErrors
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.socialPost.create({
      data: {
        itemId,
        platform,
        postedOn: postedOn!,
        url: url || null,
        notes: notes || null,
      },
    });
    if (principal.kind === "token") {
      await auditWrite(tx, {
        actorId: principal.row.id,
        action: "social.post.log",
        resource: `SocialPost:${row.id}`,
        after: { itemId, platform, postedOn: postedOn!.toISOString() },
        requestId: ctx?.requestId ?? null,
        ip: ctx?.ip ?? null,
      });
    }
    return row;
  });

  revalidateItemPages(itemId);
  return {
    id: created.id,
    itemId,
    platform: created.platform,
    postedOn: created.postedOn,
    url: created.url,
    notes: created.notes,
  };
}
