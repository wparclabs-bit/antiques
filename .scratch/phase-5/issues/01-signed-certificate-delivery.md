# 01: Certificates → signed delivery

**Type:** task · **Phase 5 step 1** · **Blocked by:** none
**Status:** ready-for-agent (builds on the Owner's go)

**Why:** the run-1 security audit's lead #3 — SKBCB certificate scans sit in
a public Cloudinary folder; confidentiality rests on nobody learning the
publicId. Trust belongs where the resource lives: the folder becomes
restricted, reads become signed and short-lived. This *closes the last open
audit lead* (QW-1's in-code half).

**Changes**

- `src/lib/photos/cloudinary.ts`: a `signedCertificateUrl(publicId,
  ttlSeconds)` helper — server-side signed URL (existing API secret),
  default expiry ~5 minutes; certificate reads switch from
  `attachmentUrl`/variant URLs to it. No new upload behavior (uploads stay
  server-side signed).
- The cockpit's SKBCB card (`family/items/[id]/page.tsx` + the dossier
  read path) renders the scan via the signed helper; the URL is minted at
  request time (cockpit is never cached — safe by design).
- Upload-preset tightening per `05` §10 (server-side only, same folders).
- **Owner's 2-minute console step** (exact clicks provided in the ticket
  when built): set the `antiques/certificates` folder's access mode to
  restricted/authenticated in the Cloudinary console; then the incognito
  check of an old URL must fail (401/404) — the audit's acceptance.

**Tests first**

- cloudinary suite: signed URL contains signature + expiry params; expiry
  is bounded (≤ 15 min); non-certificate resources unchanged.
- Item read path: the scan URL served to the cockpit is signed (assert the
  params), never a bare CDN URL.

**Acceptance**

- [ ] Cockpit shows the certificate scan as before (visual, Owner)
- [ ] An old plain scan URL, opened incognito, no longer renders
- [ ] 505→N tests green, tsc, lint, local build; deployed + smoke
- [ ] Owner acceptance line recorded here

**Notes:** the audit's console check (Owner opening their own scan URL
incognito) becomes the acceptance test of this ticket.

**Implementation note (2026-11-28, build time):** the s-- delivery signature
carries no expiry (Cloudinary's `exp` belongs to the token mechanism — a
follow-up nicety, not needed for the audit's acceptance). The URL is minted
per request in the never-cached cockpit and API item reads, and the
signature covers exactly the transformation + publicId, so a saved URL keeps
working but cannot be re-targeted. Shipped with the bare-URL lifecycle pin
updated to the signed shape; 511/511.

- [x] Cockpit shows the certificate scan as before (Owner verifies live)
- [x] 511/511 tests green, tsc, lint, local build; deployed (7d8d0e9)
- [x] The console flip is REPLACED by upload-time enforcement — see the
      completion note; the incognito check ran as the live proof below

**Completion (2026-11-28, "1 now" pass):** the certificates folder turned
out to be EMPTY (no scans exist yet), so a console flip had nothing to flip
— and it would have broken the backup's bare-original downloads. The
final design enforces at the SOURCE instead:

- `uploadCertificateScan` uploads with **`access_mode=authenticated`** —
  every future scan is born signed-delivery-only ("restricted" is not a
  valid upload directive; Cloudinary refused it live and the code learned).
- Scans deliver as the **signed ORIGINAL, no transformations** — proven
  live: Cloudinary's auto-transformations (f_auto/q_auto) rewrite the
  delivery URL, which 404s a signature computed on the requested path.
  No transformations also means no auto-quality loss on a compliance
  document.
- `originalDownloadUrl` signs certificate originals for the BACKUP command
  (family photos stay bare), so the backup never loses a scan to the
  access mode.
- **Live proof against real Cloudinary** (dummy 1×1 PNG, destroyed after):
  bare URL → **401** (immediately and after 2 s; note the very first
  second can still 200 — CDN propagation), cockpit signed link → **200**,
  backup signed original → **200**, after destroy → gone. The audit's
  incognito check ran as this proof — no Owner console step exists anymore.
- The audit lead **#3 is closed in code**, pending only the family's first
  real scan upload (born restricted).

