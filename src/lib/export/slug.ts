// The readable file-safe name rule shared by every export surface: listing
// kits (zip folders and filenames) and the backup command (per-piece photo
// folders) both turn a piece's name into something a human can navigate.
// Pure module — no I/O, no imports.

export function slugItem(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "item"
  );
}
