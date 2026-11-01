"use client";

import { useActionState, useRef, useState } from "react";
import Image from "next/image";
import {
  removeShowcaseHero,
  updateShowcaseHero,
  updateShowcaseSettings,
  updateTopItems,
} from "@/lib/showcase/actions";
import type { ShowcaseSettingsView } from "@/lib/showcase/settings";
import type { ShowcaseItem } from "@/lib/showcase/public-items";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downscaleImage } from "../items/resize-photos";
import { FormError } from "../items/form-error";

// The Settings card's forms (ticket 02). Two separate forms, like the rest
// of the page: identity text saves independently of the hero image swap.

const initial = { error: null };

export function ShowcaseIdentityForm({
  settings,
}: {
  settings: ShowcaseSettingsView;
}) {
  const [state, formAction, pending] = useActionState(updateShowcaseSettings, initial);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="showcase-name">Collection name (English visitors)</Label>
          <Input
            id="showcase-name"
            name="collectionName"
            required
            maxLength={80}
            defaultValue={settings.collectionName}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="showcase-name-alt">Collection name — Indonesian (optional)</Label>
          <Input
            id="showcase-name-alt"
            name="collectionNameAlt"
            maxLength={80}
            placeholder="e.g. Antik Keluarga Kami"
            defaultValue={settings.collectionNameAlt ?? ""}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="showcase-tagline">Tagline (English visitors)</Label>
          <Input
            id="showcase-tagline"
            name="tagline"
            maxLength={160}
            placeholder="Pieces that tell a story."
            defaultValue={settings.tagline ?? ""}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="showcase-tagline-alt">Tagline — Indonesian (optional)</Label>
          <Input
            id="showcase-tagline-alt"
            name="taglineAlt"
            maxLength={160}
            placeholder="e.g. Karya yang bercerita."
            defaultValue={settings.taglineAlt ?? ""}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="showcase-whatsapp">WhatsApp number (public)</Label>
          <Input
            id="showcase-whatsapp"
            name="whatsappNumber"
            inputMode="tel"
            placeholder="e.g. +62 812 3456 7890"
            defaultValue={settings.whatsappNumber ? `+${settings.whatsappNumber}` : ""}
          />
          <p className="text-xs text-muted-foreground">
            Every &ldquo;Enquire&rdquo; button on the public Showcase opens a chat
            with this number, pre-filled with the piece&rsquo;s name. Use a
            dedicated number — it will be visible to everyone. Until one is set,
            no WhatsApp buttons appear anywhere.
          </p>
        </div>
      </div>
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Saving…" : "Save Showcase details"}
      </Button>
      <FormError message={state.error} />
    </form>
  );
}

// The hero swap: on selection the browser downscales the chosen image (same
// helper the item photos use) before the form submits it.
export function ShowcaseHeroForm({ heroUrl }: { heroUrl: string | null }) {
  const [state, formAction, pending] = useActionState(updateShowcaseHero, initial);
  const inputRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);

  async function handleChange() {
    const input = inputRef.current;
    if (!input || !input.files || input.files.length === 0) return;

    setPreparing(true);
    try {
      const resized = await downscaleImage(input.files[0], 0.82);
      const transfer = new DataTransfer();
      transfer.items.add(resized);
      input.files = transfer.files;
    } finally {
      setPreparing(false);
    }
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      {heroUrl ? (
        <div className="flex items-start gap-4">
          <Image
            src={heroUrl}
            alt="The current hero image"
            width={160}
            height={100}
            className="w-40 rounded-lg border border-border object-cover"
            unoptimized
          />
          <p className="text-xs text-muted-foreground">
            The image buyers see at the top of the Showcase. Landscape about
            1216×832 works best; keep the subject centered — phones crop the
            sides.
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          No hero image yet — the Showcase shows a quiet placeholder until you
          upload one. Landscape about 1216×832 works best; keep the subject
          centered, because phones crop the sides.
        </p>
      )}
      <Input
        ref={inputRef}
        name="hero"
        type="file"
        accept="image/*"
        onChange={handleChange}
        className="w-fit"
      />
      {preparing ? (
        <p className="text-xs text-muted-foreground">Resizing image…</p>
      ) : null}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending || preparing} className="w-fit">
          {pending ? "Uploading…" : "Upload hero image"}
        </Button>
        {heroUrl ? <RemoveHeroForm /> : null}
      </div>
      <FormError message={state.error} />
    </form>
  );
}

function RemoveHeroForm() {
  return (
    <form action={removeShowcaseHero}>
      <Button type="submit" variant="ghost" size="sm">
        Remove
      </Button>
    </form>
  );
}

// The "Top 5" picker (ticket 08, reworked after Owner feedback): the current
// picks are always visible as a list, and each is removable on its own — the
// hidden top1..top5 inputs carry the surviving ids, and the action renumbers
// automatically. Adding appends to the end. Fewer than five is fine.
const TOPS_MAX = 5;

export function ShowcaseTopItemsForm({
  items,
  current,
}: {
  items: Array<{ id: string; name: string }>;
  current: ShowcaseItem[];
}) {
  const [state, formAction, pending] = useActionState(updateTopItems, initial);
  const pickedIds = new Set(current.map((item) => item.id));
  const addable = items.filter((item) => !pickedIds.has(item.id));
  const slotsOpen = current.length < TOPS_MAX;

  // The surviving ids, rank order, as the hidden inputs every form here
  // carries so the action always rewrites the whole selection.
  const hiddenRanks = (excludeId?: string) =>
    current
      .filter((item) => item.id !== excludeId)
      .map((item, index) => (
        <input key={item.id} type="hidden" name={`top${index + 1}`} value={item.id} />
      ));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          Currently highlighted ({current.length}/{TOPS_MAX})
        </p>
        {current.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing highlighted yet — add your first pick below and it appears
            in the strip under the Showcase hero.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {current.map((item, index) => (
              <li
                key={item.id}
                className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
              >
                <span className="w-5 text-sm font-bold text-muted-foreground">
                  {index + 1}
                </span>
                {item.photos[0] ? (
                  <Image
                    src={item.photos[0].small}
                    alt=""
                    width={48}
                    height={48}
                    className="size-12 rounded-lg border border-border object-cover"
                    unoptimized
                  />
                ) : (
                  <span className="size-12 rounded-lg border border-border" />
                )}
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {item.name}
                </span>
                <RemovePickForm current={current} excludeId={item.id} name={item.name} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {slotsOpen ? (
        <form action={formAction} className="flex flex-wrap items-end gap-3">
          {hiddenRanks()}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="top-add">
              {current.length === 0 ? "Add your first pick" : "Add another piece"}
            </Label>
            <select
              id="top-add"
              name={`top${current.length + 1}`}
              className="h-8 w-72 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            >
              {addable.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={pending || addable.length === 0}>
            {pending ? "Saving…" : "Add to top picks"}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          All five positions are taken — remove a piece to add a different one.
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        The strip shows your picks in this order at the top of the Showcase.
        Pieces that are sold or drafted later drop off by themselves.
      </p>
      <FormError message={state.error} />
    </div>
  );
}

// One pick's Remove button: posts the surviving ids (rank order) so the
// action rewrites the whole selection minus this piece, renumbering it.
function RemovePickForm({
  current,
  excludeId,
  name,
}: {
  current: ShowcaseItem[];
  excludeId: string;
  name: string;
}) {
  const [state, formAction, pending] = useActionState(updateTopItems, initial);
  return (
    <form action={formAction}>
      {current
        .filter((item) => item.id !== excludeId)
        .map((item, index) => (
          <input key={item.id} type="hidden" name={`top${index + 1}`} value={item.id} />
        ))}
      <Button
        type="submit"
        variant="ghost"
        size="xs"
        disabled={pending}
        aria-label={`Remove ${name} from the top picks`}
      >
        {pending ? "…" : "Remove"}
      </Button>
      {state.error ? <FormError message={state.error} /> : null}
    </form>
  );
}
