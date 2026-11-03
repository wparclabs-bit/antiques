# 05: The public Item page — gallery, story, enquire

**What to build:** The shareable page behind "View piece →", at `/piece/[id]` (distinct
from the cockpit's `/family/items/...`). Top-to-bottom: swipeable photo gallery (the
Item's photos, display URLs, position order) → the story (provenance) → condition notes
→ the Item's attributes rendered per its category template (material, era, dimensions…)
→ the prominent WhatsApp "Enquire about this piece" button, deep link pre-filled with
"Hi, I'm interested in [Name] on your Showcase" → a quiet back-to-collection link.
Draft, Sold, Shipped, and unknown ids render not-found — the page simply doesn't exist
for them. Open Graph metadata (title = Item name, image = first photo) so a link pasted
into WhatsApp shows a real preview of the piece — this page's whole purpose is being
shared in chats. Data only through the ticket-03 module.

**Blocked by:** 03, 04 (needs the wall and the shell it sits in).

**Status:** ready-for-human

- [x] `/piece/[id]` renders gallery → story → condition → attributes → prefilled WhatsApp enquire → back link
- [x] Draft/Sold/Shipped/unknown ids render not-found
- [x] Open Graph metadata with name + first photo (WhatsApp link previews work)
- [x] No private fields anywhere in the payload or render
- [x] Works at phone width; suite, typecheck, lint, build clean

## Comments

**2026-10-31 (agent):** Implemented. Commit `f5b8d79`. `/piece/[id]`: lead photo + thumbnail strip, story (visitor's language, see 06), condition, category-template details, yellow WhatsApp enquire (pre-filled with the piece's name in the visitor's language), back link. Draft/Sold/Shipped/unknown ⇒ `notFound()` (renders the shared 404 — "Back to the Catalog" goes to /family; revisit if buyer-facing 404 copy ever matters). Open Graph: title = name, image = first photo → WhatsApp link previews work.

**2026-11-04 (Owner):** Accepted on Vercel — verified on the live site, looks right.
