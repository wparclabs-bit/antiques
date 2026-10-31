"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth/session";
import { SHOWCASE_LANG_COOKIE } from "./language";
import {
  destroyItemPhoto,
  photoUploadProblem,
  uploadShowcaseHero,
} from "@/lib/photos/cloudinary";
import { DEFAULT_COLLECTION_NAME } from "./settings";

// Owner-only Server Actions for the Showcase's Settings card (ticket 02).

export type ActionState = { error: string | null };

const NAME_MAX = 80;
const TAGLINE_MAX = 160;

function whatsappDigits(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 16) return null;
  return digits;
}

export async function updateShowcaseSettings(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireOwner();

  const collectionName = String(formData.get("collectionName") ?? "").trim();
  const tagline = String(formData.get("tagline") ?? "").trim();
  const whatsappRaw = String(formData.get("whatsappNumber") ?? "").trim();

  if (collectionName.length === 0 || collectionName.length > NAME_MAX) {
    return { error: `The collection name needs 1–${NAME_MAX} characters.` };
  }
  if (tagline.length > TAGLINE_MAX) {
    return { error: `The tagline can be at most ${TAGLINE_MAX} characters.` };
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
    create: { id: "main", collectionName, tagline: tagline || null, whatsappNumber },
    update: { collectionName, tagline: tagline || null, whatsappNumber },
  });

  revalidatePath("/family/settings");
  revalidatePath("/");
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

  revalidatePath("/family/settings");
  revalidatePath("/");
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

  revalidatePath("/family/settings");
  revalidatePath("/");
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
  });
}
