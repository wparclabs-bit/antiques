import type { Prisma } from "@/generated/prisma/client";
import type { Principal } from "@/lib/catalog/service";

// The TOKEN-actor audit writer (Phase 4, PR 4.1 — file 03 §11). Every API
// write commits one AuditEvent row IN THE SAME TRANSACTION as its
// mutation — a rollback takes the audit row back, so the trail cannot
// lie. Token writes differ from UI writes only in actorType: one audit
// stream, two actor kinds (file 06 §5).

export type AuditWriteInput = {
  actorId: string;
  action: string;
  resource: string;
  before?: unknown;
  after?: unknown;
  requestId?: string | null;
  ip?: string | null;
};

export async function auditWrite(
  db: Prisma.TransactionClient,
  input: AuditWriteInput
): Promise<void> {
  await db.auditEvent.create({
    data: {
      actorType: "TOKEN",
      actorId: input.actorId,
      action: input.action,
      resource: input.resource,
      ...(input.before !== undefined ? { before: input.before as Prisma.InputJsonValue } : {}),
      ...(input.after !== undefined ? { after: input.after as Prisma.InputJsonValue } : {}),
      ...(input.requestId ? { requestId: input.requestId } : {}),
      ...(input.ip ? { ip: input.ip } : {}),
    },
  });
}

// Phase 4 (PR 4.3): the lifecycle-ish mutations audit BOTH actor kinds —
// the cockpit's USER rows exactly as their actions always wrote them, the
// API's rows as TOKEN. One helper builds the create-data so no service
// re-derives the shape.
export type AuditActor = { actorType: "USER" | "TOKEN"; actorId: string };

export function actorFrom(principal: Principal): AuditActor {
  return principal.kind === "user"
    ? { actorType: "USER", actorId: principal.user.id }
    : { actorType: "TOKEN", actorId: principal.row.id };
}

export function auditEventData(
  actor: AuditActor,
  input: {
    action: string;
    resource: string;
    before?: unknown;
    after?: unknown;
    requestId?: string | null;
    ip?: string | null;
  }
): Prisma.AuditEventUncheckedCreateInput {
  return {
    actorType: actor.actorType,
    actorId: actor.actorId,
    action: input.action,
    resource: input.resource,
    ...(input.before !== undefined ? { before: input.before as Prisma.InputJsonValue } : {}),
    ...(input.after !== undefined ? { after: input.after as Prisma.InputJsonValue } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.ip ? { ip: input.ip } : {}),
  };
}
