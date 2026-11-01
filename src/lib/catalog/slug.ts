// The item's Showcase address (ticket 05 follow-up): /piece/<slug>, derived
// from the main name and stored on the Item so links are stable and renames
// update the address deliberately. Old id links redirect to the slug.

export function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // fold accented letters to their base
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// First free slug for a base ("meja-bulet" → "meja-bulet-2" when taken).
export function firstFreeSlug(base: string, taken: Set<string>): string {
  const safeBase = base.length > 0 ? base : "piece";
  if (!taken.has(safeBase)) return safeBase;
  for (let n = 2; ; n++) {
    const candidate = `${safeBase}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
