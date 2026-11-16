import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { revalidateItemPages } from "@/lib/revalidate";
import { auditEventData } from "@/lib/api/audit";
import {
  CatalogStateError,
  GateExportBlockedError,
  ValidationError,
} from "@/lib/catalog/errors";
import { canTransition, exportGateBlocks, SKBCB_BLOCKED_MESSAGE } from "@/lib/lifecycle/lifecycle";
import { itemDetailById, type ItemDetail, type Principal } from "@/lib/catalog/service";
import { markItemCataloged } from "@/lib/catalog/write-service";
import type { ItemState } from "@/generated/prisma/enums";

// The lifecycle transition use-case (Phase 4, PR 4.3 — extracted from the
// action). `target` names the state being entered; the item must be in its
// one predecessor. Two steps are NOT transitions: marking Cataloged is the
// completeness gate (markItemCataloged — the transitions endpoint routes it
// here per 03 §4 row 12), and marking Sold belongs to the sale-recording
// use-case — routing either through here would bypass the check that
// guards the step. Both actor kinds audit exactly as the action always did.

export type AuditContext = { requestId?: string | null; ip?: string | null };

function assertCatalogWrite(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("catalog:write")) {
    throw new ForbiddenError("This token lacks the catalog:write scope.");
  }
}

// The API's transition vocabulary (03 §4 row 12): CATALOGED joins the
// action's three — SOLD refuses with the sale endpoint's address.
const TRANSITION_TARGETS = ["CATALOGED", "LISTED", "RESERVED", "SHIPPED"] as const;

export async function transitionItemState(
  principal: Principal,
  itemId: string,
  target: string,
  ctx?: AuditContext
): Promise<ItemDetail | null> {
  assertCatalogWrite(principal);

  if (target === "SOLD") {
    throw new ValidationError(
      "Recording the sale marks an item Sold — PUT /api/v1/items/{id}/sale records the price, marketplace and date."
    );
  }
  if (!(TRANSITION_TARGETS as readonly string[]).includes(target)) {
    throw new ValidationError("Unknown lifecycle step.");
  }

  const item = await prisma.item.findUnique({ where: { id: itemId } });
  if (!item) return null;

  if (target === "CATALOGED") {
    return markItemCataloged(principal, itemId, ctx);
  }

  if (!canTransition(item.state, target as ItemState)) {
    throw new CatalogStateError(
      `A ${item.state.toLowerCase()} item cannot be marked ${target.toLowerCase()}.`
    );
  }

  if (target === "LISTED") {
    const activeListings = await prisma.listing.findMany({
      where: { itemId, status: "ACTIVE" },
      include: { marketplace: true },
    });
    if (activeListings.length === 0) {
      throw new CatalogStateError(
        "Record a listing on this item and mark it active first — an item is Listed when one of its offers is live."
      );
    }
    const international = activeListings.some(
      (listing) => listing.marketplace.region === "INTERNATIONAL"
    );
    if (international && exportGateBlocks(item)) {
      throw new GateExportBlockedError(SKBCB_BLOCKED_MESSAGE);
    }
  }

  // The state, its history row and the audit row commit together, so none
  // of the three can drift (ticket 07; PR 8 adds the audit).
  await prisma.$transaction(async (tx) => {
    await tx.item.update({
      where: { id: itemId },
      data: { state: target as ItemState },
    });
    await tx.lifecycleEvent.create({
      data: { itemId, state: target as ItemState },
    });
    await tx.auditEvent.create({
      data: auditEventData(
        principal.kind === "user"
          ? { actorType: "USER", actorId: principal.user.id }
          : { actorType: "TOKEN", actorId: principal.row.id },
        {
          action: "item.transition",
          resource: `Item:${itemId}`,
          before: { state: item.state },
          after: { state: target },
          requestId: ctx?.requestId ?? null,
          ip: ctx?.ip ?? null,
        }
      ),
    });
  });
  revalidateItemPages(itemId);
  return itemDetailById(principal, itemId);
}
