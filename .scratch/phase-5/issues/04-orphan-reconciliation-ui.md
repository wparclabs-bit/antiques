# 04: Orphan-photo reconciliation UI (Settings → Maintenance)

**Type:** task · **Phase 5 step 4** · **Blocked by:** none
**Status:** ready-for-agent (builds on the Owner's go)

**Why:** roadmap Phase 5 task 4 — deletes that failed mid-flight, test runs,
and manual Cloudinary uploads leave originals the database doesn't know.
Today the only reconciliation is the read-only `--dry-run` path; this adds
the human-confirmed `--apply`.

**Changes**

- **Scan**: list Cloudinary resources under `antiques/items` (plus the
  showcase hero + certificates folders) and diff against `Photo` rows /
  `ShowcaseSetting` / SKBCB scan fields → the orphan set (in Cloudinary,
  unknown to the database).
- **Settings → Maintenance card**: shows the orphan count + list
  (publicId, size, uploaded-at), **nothing is deleted automatically**; the
  Owner selects or types the item count to confirm (typed-count guard, the
  Delete-Item pattern), then the use-case destroys exactly the confirmed
  set, writing one `AuditEvent` per destroy (USER actor).
- Server action seam only (no new API surface); Cloudinary destroy is
  best-effort per file with a per-file result list, never partial-silent.

**Tests first**

- reconcile suite (pure): the diff builder — DB-known set vs folder set →
  orphans, missing-DB-rows edge (a photo row whose Cloudinary file is gone
  is NOT an orphan; it is already clean), hero/certificates excluded from
  blanket deletion.
- actions suite (DB + stubbed Cloudinary): scan → confirm typed count →
  destroy only the confirmed ids → audit rows written → second scan empty.

**Acceptance**

- [ ] The scan runs against production and the Owner eyeballs the list
- [ ] A confirm-and-delete round leaves the second scan empty
- [ ] Owner acceptance line recorded here
