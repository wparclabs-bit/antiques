import { revalidatePath, revalidateTag } from "next/cache";

// The public Showcase caches its reads at the edge under this tag (ADR-0004:
// same content for every visitor, so it may be cached — unlike the cockpit).
// Any mutation that touches Showcase-visible data busts it, so the window
// stays honest within seconds of a family edit.
export function revalidateShowcase() {
  // "max": every cached profile under the tag goes stale immediately.
  revalidateTag("showcase", "max");
}

// Every mutation that touches an Item (or its satellites — photos,
// listings, certificates) refreshes the same three pages: the item's own
// page, the Catalog list, and the needs-clearance checklist (the 50+ flag
// and SKBCB visibility change with the record). Spelled once so a new
// action cannot forget a page.
export function revalidateItemPages(itemId: string) {
  revalidateShowcase();
  revalidatePath(`/family/items/${itemId}`);
  revalidatePath("/family");
  revalidatePath("/family/clearance");
}
