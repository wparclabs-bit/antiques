# 01: Download photos (ZIP) — per-item, original quality, Cataloged onward

**What to build:** The Owner opens a piece's page in the cockpit and clicks
"Download photos (ZIP)": one click delivers every photo of that piece at
original quality, inside a ZIP named after the piece, files numbered in the
piece's photo order. The button is hidden while the piece is a Draft and
stays available once Cataloged — including after the piece is Sold or
Shipped, so the archive stays exportable.

**Blocked by:** None (can start immediately).

**Status:** done

- [x] The export module builds a per-item ZIP: the piece's own name with a
      position number (`<piece>-1.jpg`, `<piece>-2.jpg`, … — amended
      2026-11-04 from `photo-1`/`photo-2`), carrying the stored originals'
      bytes; a run where nothing downloads yields no ZIP at all (no empty
      success)
- [x] ZIP filename is the piece's slug (amended 2026-11-04: `<piece>.zip`,
      was `<piece>-photos.zip`)
- [x] Draft pieces are refused with a clear error; every later state works
- [x] The download route is session-guarded (signed-out gets rejected)
- [x] The cockpit item page shows the button for Cataloged-and-later states
      and hides it for Drafts
- [x] Tests mirror the listing-kit suite: ZIP contents asserted by loading
      the archive, state gate, signed-out rejection
- [x] Suite, typecheck, lint, build clean (lint: 0 errors; the vendored
      AccordionGallery img warning remains by design. Pre-existing findings
      cleared too: SideRays refs exemption + unused import)

## Comments

**2026-11-04 (agent):** Implemented. Commits `89f61ae` (lint chore) + `110a41c`.
`buildItemPhotosZip` beside the kit builders (auth inside, Draft/unknown/no-photos
⇒ null → 404); `originalUrl` added to the photo storage module (base CDN file, no
transformation); route `photos-zip` mirrors the listing-kit route; button lives on
the Photos card (state gate at render). 5 new tests — 172/172, tsc/lint/build clean.

**2026-11-04 (Owner):** Verified on Vercel — "Done good Enough".

**2026-11-04 (Owner feedback, same day):** ZIP naming aligned with the
backup: the download is now `<piece>.zip` carrying `<piece>-1.jpg`,
`<piece>-2.jpg`, … (was `<piece>-photos.zip` with `photo-1.jpg`…).
Deployed.
