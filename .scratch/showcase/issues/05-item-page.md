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

**Status:** ready-for-agent

- [ ] `/piece/[id]` renders gallery → story → condition → attributes → prefilled WhatsApp enquire → back link
- [ ] Draft/Sold/Shipped/unknown ids render not-found
- [ ] Open Graph metadata with name + first photo (WhatsApp link previews work)
- [ ] No private fields anywhere in the payload or render
- [ ] Works at phone width; suite, typecheck, lint, build clean
