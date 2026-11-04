"use client";

import { useActionState, useState } from "react";
import {
  addPhotos,
  catalogItem,
  deleteItem,
  removePhoto,
  setCostBasis,
  type ActionState,
} from "@/lib/catalog/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormError } from "../form-error";
import { PhotosInput } from "../photos-input";

// The small action forms on the item page. Each is its own <form> so one
// pending submit never blocks the others.

const initial: ActionState = { error: null };

function Error({ state }: { state: ActionState }) {
  return <FormError message={state.error} />;
}

export function AddPhotosForm({ itemId }: { itemId: string }) {
  const [state, formAction, pending] = useActionState(addPhotos, initial);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="itemId" value={itemId} />
      <Label htmlFor="add-photos">Add photos</Label>
      <PhotosInput id="add-photos" />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Uploading…" : "Upload"}
      </Button>
      <Error state={state} />
    </form>
  );
}

export function RemovePhotoButton({ photoId }: { photoId: string }) {
  const [state, formAction, pending] = useActionState(removePhoto, initial);

  return (
    <form action={formAction}>
      <input type="hidden" name="photoId" value={photoId} />
      <Button
        type="submit"
        variant="destructive"
        size="xs"
        disabled={pending}
        aria-label="Remove this photo"
      >
        {pending ? "…" : "Remove"}
      </Button>
      {state.error ? <Error state={state} /> : null}
    </form>
  );
}

export function CostBasisForm({
  itemId,
  costBasisIdr,
}: {
  itemId: string;
  costBasisIdr: number | null;
}) {
  const [state, formAction, pending] = useActionState(setCostBasis, initial);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="itemId" value={itemId} />
      <Label htmlFor="cost-basis">
        Cost basis (IDR) — only the Owner can see or set this
      </Label>
      <div className="flex items-start gap-2">
        <div className="flex flex-col gap-1">
          <Input
            id="cost-basis"
            name="costBasisIdr"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            placeholder="e.g. 3500000"
            defaultValue={costBasisIdr ?? ""}
            aria-invalid={state.error ? true : undefined}
          />
        </div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        What this piece cost us (0 for inherited items). Leave empty to clear.
      </p>
      <Error state={state} />
    </form>
  );
}

export function CatalogButton({ itemId }: { itemId: string }) {
  const [state, formAction, pending] = useActionState(catalogItem, initial);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="itemId" value={itemId} />
      <Button type="submit" disabled={pending}>
        {pending ? "Checking…" : "Mark as Cataloged"}
      </Button>
      <Error state={state} />
    </form>
  );
}

// The shared delete-warning copy (the item page card and this form say the
// same thing, maintained once).
export const DELETE_WARNING =
  "This removes the record for good — the photos, the history, and the stored " +
  "originals. A recent backup is the safety net; nothing else brings a deleted " +
  "record back.";

// The typed-name gate (Owner decision, 2026-11-05): the button stays
// disabled until the piece's name is typed exactly — and the action checks
// the typed name on the server too, so this is not the only gate. Only
// Drafts can be deleted; Cataloged and beyond never see this form.
export function DeleteItemForm({ itemId, name }: { itemId: string; name: string }) {
  const [state, formAction, pending] = useActionState(deleteItem, initial);
  const [typed, setTyped] = useState("");

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="itemId" value={itemId} />
      <Label htmlFor="delete-confirm">
        Type &ldquo;{name}&rdquo; to unlock the delete button
      </Label>
      <Input
        id="delete-confirm"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
      />
      <Button
        type="submit"
        variant="destructive"
        disabled={pending || typed !== name}
      >
        {pending ? "Deleting…" : "Delete this draft"}
      </Button>
      <p className="text-xs text-muted-foreground">{DELETE_WARNING}</p>
      <Error state={state} />
    </form>
  );
}
