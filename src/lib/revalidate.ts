import { revalidatePath, revalidateTag } from "next/cache";
import { cacheLife, cacheTag } from "next/cache";

// The public Showcase caches its reads at the edge under this tag (ADR-0004:
// same content for every visitor, so it may be cached — unlike the cockpit).
// Any mutation that touches Showcase-visible data busts it, so the window
// stays honest within seconds of a family edit.
export function revalidateShowcase() {
  // "max": every cached profile under the tag goes stale immediately.
  revalidateTag("showcase", "max");
}

// The cache-side twin of revalidateShowcase: every cached Showcase read
// opens with this, so the tag and freshness live in exactly one place.
// The short window (60s revalidate, 5 min hard expire) keeps design
// iterations and direct-DB changes visible fast; mutations still bust the
// tag instantly.
export function declareShowcaseCache() {
  cacheTag("showcase");
  cacheLife({ stale: 5, revalidate: 60, expire: 300 });
}

// The trio every Showcase Settings action needs: the public window, the
// Settings page, and the landing (hero/top-5/name/tagline all render there).
export function revalidateShowcaseAndSettings() {
  revalidateShowcase();
  revalidatePath("/family/settings");
  revalidatePath("/");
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
