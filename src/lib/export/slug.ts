// The readable file-safe name rules shared by the ZIP exports (listing kits,
// per-item photos) and the backup command. Pure module — no I/O, no imports.

export function slugItem(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "item"
  );
}

// The folder/file base for one piece: its canonical slug when the record
// has one, else a readable form of the name. The single definition of the
// rule that keeps the ZIP exports and the backup calling a piece the same
// thing (code review, 2026-11-04 — was duplicated in kit.ts and plan.ts).
export function pieceBase(slug: string | null, name: string): string {
  return slug ?? slugItem(name);
}
