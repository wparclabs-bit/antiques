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
          <Label htmlFor="showcase-name">Collection name</Label>
          <Input
            id="showcase-name"
            name="collectionName"
            required
            maxLength={80}
            defaultValue={settings.collectionName}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="showcase-tagline">Tagline</Label>
          <Input
            id="showcase-tagline"
            name="tagline"
            maxLength={160}
            placeholder="Pieces that tell a story."
            defaultValue={settings.tagline ?? ""}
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

// The "Top 5" picker (ticket 08): five positions, each pointing at a
// public-visible piece. Leave later positions empty for a shorter strip.
const topSelectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export function ShowcaseTopItemsForm({
  items,
  current,
}: {
  items: Array<{ id: string; name: string }>;
  current: Array<{ rank: number; id: string }>;
}) {
  const [state, formAction, pending] = useActionState(updateTopItems, initial);
  const byRank = new Map(current.map((pick) => [pick.rank, pick.id]));

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
        {[1, 2, 3, 4, 5].map((rank) => (
          <div key={rank} className="flex flex-col gap-1.5">
            <Label htmlFor={`top-${rank}`}>#{rank}</Label>
            <select
              id={`top-${rank}`}
              name={`top${rank}`}
              defaultValue={byRank.get(rank) ?? ""}
              className={topSelectClass}
            >
              <option value="">— none —</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Saving…" : "Save top 5"}
      </Button>
      <p className="text-xs text-muted-foreground">
        These appear in a strip at the top of the Showcase, under the hero.
        Pieces that are sold or drafted later drop off the strip by themselves.
      </p>
      <FormError message={state.error} />
    </form>
  );
}
