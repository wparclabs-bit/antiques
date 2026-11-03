# 02: WhatsApp buttons — request wording (public) + Share (cockpit)

**What to build:** The public piece page keeps its single WhatsApp button
but its pre-filled message becomes the Owner's request wording — the
piece's name and the page's link in the visitor's language — so a visitor
asks the family about that specific piece in one tap. The landing page's
general contact button is untouched. Each card in the cockpit catalog gains
a Share button that opens WhatsApp with text only and no number, so
WhatsApp's own chat picker lets the family choose where to send "What do
you think of this piece?" plus the story's first line and the public link
(Indonesian main fields — family-chat language). No stored number still
means no public button anywhere.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] The piece-page message becomes "Hello! I would like to request this
      piece: [Name] <link>" (EN) / "Halo! Saya ingin menanyakan barang ini:
      [Name] <link>" (ID), built in the visitor's language
- [x] The button label and the landing general button are unchanged
- [x] A share-URL builder exists: text-only wa.me link (no number), message
      encoded, null-safe by design
- [x] The cockpit share message carries main-field name + first story line
      + public slug link, in the Indonesian wording
- [x] Every catalog card renders the Share button; it renders even when no
      family number is configured (it needs none)
- [x] New strings live in the bilingual dictionary (compiler-checked keys)
- [x] Tests: message builders (EN/ID, name + line + link present), share
      URL builder (encoded text, no number param)
- [x] Suite, typecheck, lint, build clean

## Comments

**2026-11-04 (agent):** Implemented, commit (see git log). `enquireMessage`
gained the url parameter (request wording per the Owner's round-4 answer);
`shareMessage` + `whatsappShareUrl` added; new links module resolves the
absolute piece URL from request headers (slug canonical, id fallback).
Catalog cards grew slug + provenance on the list seam (additive) and a
Share footer button — opens WhatsApp with text only, recipient picked in
WhatsApp ("check our contact number from WA"). Cockpit sends the
Indonesian wording (main fields = family-chat language, per spec). 5 new
pure tests — 177/177, lint 0 errors (the vendored img warning remains).

**2026-11-04 (Owner):** Verified on Vercel — "Done good Enough".
