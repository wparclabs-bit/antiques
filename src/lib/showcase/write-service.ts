import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { revalidateShowcaseAndSettings } from "@/lib/revalidate";
import { auditWrite } from "@/lib/api/audit";
import { ValidationError } from "@/lib/catalog/errors";
import { whatsappDigits } from "@/lib/showcase/settings";
import { photoVariantUrl } from "@/lib/photos/cloudinary";
import type { Principal } from "@/lib/catalog/service";

// The showcase identity PUT (Phase 4, PR 4.4). Same rules as the Settings
// form (collection name ≤80, tagline ≤160, the alt pair, WhatsApp digits
// 8–16), the same upsert of the "main" singleton, and the same cache
// revalidation — a scripted rename reaches the public Showcase exactly
// like a form save does. The hero is NOT on the wire (04's input schema
// has none): uploads stay a cockpit flow. Tokens audit; the cockpit's
// action never did.

export type AuditContext = { requestId?: string | null; ip?: string | null };

const NAME_MAX = 80;
const TAGLINE_MAX = 160;

function assertSettingsWrite(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("settings:write")) {
    throw new ForbiddenError("This token lacks the settings:write scope.");
  }
}

export type ShowcaseProfileWire = {
  collectionName: string;
  tagline: string | null;
  collectionNameAlt: string | null;
  taglineAlt: string | null;
  whatsappNumber: string | null;
  heroImageUrl: string | null;
  updatedAt: Date;
};

export async function updateShowcaseProfile(
  principal: Principal,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<ShowcaseProfileWire> {
  assertSettingsWrite(principal);

  const fieldErrors: Record<string, string> = {};

  const text = (raw: unknown) => (typeof raw === "string" ? raw.trim() : "");
  const collectionName = text(input.collectionName);
  const collectionNameAlt = text(input.collectionNameAlt);
  const tagline = text(input.tagline);
  const taglineAlt = text(input.taglineAlt);
  const whatsappRaw = text(input.whatsappNumber);

  if (collectionName.length === 0 || collectionName.length > NAME_MAX) {
    fieldErrors.collectionName = `The collection name needs 1–${NAME_MAX} characters.`;
  }
  if (collectionNameAlt.length > NAME_MAX) {
    fieldErrors.collectionNameAlt = `The Indonesian name can be at most ${NAME_MAX} characters.`;
  }
  if (tagline.length > TAGLINE_MAX) {
    fieldErrors.tagline = `The tagline can be at most ${TAGLINE_MAX} characters.`;
  }
  if (taglineAlt.length > TAGLINE_MAX) {
    fieldErrors.taglineAlt = `The Indonesian tagline can be at most ${TAGLINE_MAX} characters.`;
  }

  let whatsappNumber: string | null = null;
  if (whatsappRaw.length > 0) {
    whatsappNumber = whatsappDigits(whatsappRaw);
    if (!whatsappNumber) {
      fieldErrors.whatsappNumber =
        "That does not look like a WhatsApp number — use digits (and + or spaces), 8–16 of them.";
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; "),
      fieldErrors
    );
  }

  const row = await prisma.$transaction(async (tx) => {
    const saved = await tx.showcaseSetting.upsert({
      where: { id: "main" },
      create: {
        id: "main",
        collectionName,
        tagline: tagline || null,
        collectionNameAlt: collectionNameAlt || null,
        taglineAlt: taglineAlt || null,
        whatsappNumber,
      },
      update: {
        collectionName,
        tagline: tagline || null,
        collectionNameAlt: collectionNameAlt || null,
        taglineAlt: taglineAlt || null,
        whatsappNumber,
      },
    });
    if (principal.kind === "token") {
      await auditWrite(tx, {
        actorId: principal.row.id,
        action: "showcase.update",
        resource: "ShowcaseSetting:main",
        before: undefined,
        after: { collectionName, tagline: tagline || null, whatsappNumber },
        requestId: ctx?.requestId ?? null,
        ip: ctx?.ip ?? null,
      });
    }
    return saved;
  });

  revalidateShowcaseAndSettings();
  return {
    collectionName: row.collectionName,
    tagline: row.tagline,
    collectionNameAlt: row.collectionNameAlt,
    taglineAlt: row.taglineAlt,
    whatsappNumber: row.whatsappNumber,
    heroImageUrl:
      row.heroImagePublicId && row.heroImageFormat
        ? photoVariantUrl(
            { publicId: row.heroImagePublicId, format: row.heroImageFormat },
            "display"
          )
        : null,
    updatedAt: row.updatedAt,
  };
}
