"use server";

import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth/session";
import { revalidateShowcaseAndSettings } from "@/lib/revalidate";
import { SHOWCASE_LANG_COOKIE } from "./language";
import {
  destroyItemPhoto,
  photoUploadProblem,
  uploadShowcaseHero,
} from "@/lib/photos/cloudinary";
import { DEFAULT_COLLECTION_NAME, whatsappDigits } from "./settings";
import { SHOWCASE_STATES } from "./public-items";

// Owner-only Server Actions for the Showcase's Settings card (ticket 02).

export type ActionState = { error: string | null };

const NAME_MAX = 80;
const TAGLINE_MAX = 160;

export async function updateShowcaseSettings(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireOwner();

  const collectionName = String(formData.get("collectionName") ?? "").trim();
  const collectionNameAlt = String(formData.get("collectionNameAlt") ?? "").trim();
  const tagline = String(formData.get("tagline") ?? "").trim();
  const taglineAlt = String(formData.get("taglineAlt") ?? "").trim();
  const whatsappRaw = String(formData.get("whatsappNumber") ?? "").trim();

  if (collectionName.length === 0 || collectionName.length > NAME_MAX) {
    return { error: `The collection name needs 1–${NAME_MAX} characters.` };
  }
  if (collectionNameAlt.length > NAME_MAX) {
    return { error: `The Indonesian name can be at most ${NAME_MAX} characters.` };
  }
  if (tagline.length > TAGLINE_MAX) {
    return { error: `The tagline can be at most ${TAGLINE_MAX} characters.` };
  }
  if (taglineAlt.length > TAGLINE_MAX) {
    return { error: `The Indonesian tagline can be at most ${TAGLINE_MAX} characters.` };
  }
  let whatsappNumber: string | null = null;
  if (whatsappRaw.length > 0) {
    whatsappNumber = whatsappDigits(whatsappRaw);
    if (!whatsappNumber) {
      return {
        error:
          "That does not look like a WhatsApp number — use digits (and + or spaces), 8–16 of them.",
      };
    }
  }

  await prisma.showcaseSetting.upsert({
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

  revalidateShowcaseAndSettings();
  return { error: null };
}

// Swap the hero image whole: upload the new original, then best-effort
// destroy the previous one (same policy as item photos).
export async function updateShowcaseHero(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireOwner();

  const file = formData.get("hero");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose an image first." };
  }
  const problem = photoUploadProblem([file]);
  if (problem) return { error: problem };

  const stored = await uploadShowcaseHero(file);
  const existing = await prisma.showcaseSetting.findUnique({ where: { id: "main" } });
  if (existing?.heroImagePublicId) {
    await destroyItemPhoto(existing.heroImagePublicId);
  }

  await prisma.showcaseSetting.upsert({
    where: { id: "main" },
    create: {
      id: "main",
      collectionName: DEFAULT_COLLECTION_NAME,
      heroImagePublicId: stored.publicId,
      heroImageFormat: stored.format,
    },
    update: {
      heroImagePublicId: stored.publicId,
      heroImageFormat: stored.format,
    },
  });

  revalidateShowcaseAndSettings();
  return { error: null };
}

// Plain form action (no useActionState): the remove button needs no error
// state — the page re-renders with the hero gone, or the action throws.
export async function removeShowcaseHero(): Promise<void> {
  await requireOwner();

  const existing = await prisma.showcaseSetting.findUnique({ where: { id: "main" } });
  if (existing?.heroImagePublicId) {
    await destroyItemPhoto(existing.heroImagePublicId);
  }
  await prisma.showcaseSetting.upsert({
    where: { id: "main" },
    create: { id: "main", collectionName: DEFAULT_COLLECTION_NAME },
    update: { heroImagePublicId: null, heroImageFormat: null },
  });

  revalidateShowcaseAndSettings();
}

// The visitor's EN·ID choice (ticket 06): a cookie the per-request pages
// read back. Public by design — no login gates a language preference.
export async function setShowcaseLanguage(formData: FormData): Promise<void> {
  const lang = String(formData.get("lang") ?? "") === "id" ? "id" : "en";
  const jar = await cookies();
  jar.set(SHOWCASE_LANG_COOKIE, lang, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    // Batch A3: the cookie carries no secret, but cookies a script can read
    // are a habit worth breaking — and HttpOnly costs nothing. Secure in
    // production only (local dev runs on http://localhost), same rule as
    // the session cookie.
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}

// The family's hand-picked "Top 6" (ticket 08): six positions, 1st–6th.
// Each is empty or a public-visible item; duplicates are refused; ranks that
// fall out of the selection are cleared. Fewer than six is fine — the
// public strip shows what exists.
export async function updateTopItems(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireOwner();

  const picked: Array<{ rank: number; id: string }> = [];
  const seen = new Set<string>();
  for (let rank = 1; rank <= 6; rank++) {
    const id = String(formData.get(`top${rank}`) ?? "").trim();
    if (id.length === 0) continue;
    if (seen.has(id)) {
      return { error: "The same piece is picked twice — each position needs a different item." };
    }
    seen.add(id);
    picked.push({ rank, id });
  }

  for (const { rank, id } of picked) {
    const item = await prisma.item.findFirst({
      where: { id, state: { in: [...SHOWCASE_STATES] } },
      select: { id: true },
    });
    if (!item) {
      return {
        error: `Position ${rank} points at a piece that is not visible on the Showcase (draft, sold, or unknown).`,
      };
    }
  }

  await prisma.$transaction([
    // Clear everything first — including items no longer picked...
    prisma.item.updateMany({ where: { topRank: { not: null } }, data: { topRank: null } }),
    // ...then rank the new selection in order.
    ...picked.map((pick) =>
      prisma.item.update({ where: { id: pick.id }, data: { topRank: pick.rank } })
    ),
  ]);

  revalidateShowcaseAndSettings();
  return { error: null };
}
