# 08 — Data Governance Plan

**Date:** 2026-11-06 · Scope: how the data changes shape over years without lying about its history. The family archive compounds in value only if its records stay trustworthy.

## 1. Schema evolution rules

1. **Prisma migrations, forward-only.** Never edit an applied migration (the CRLF checksum-drift gotcha already cost a `_prisma_migrations` repair once — the rule is now: *local CRLF settings are a migration-corruption risk; treat applied files as immutable*).
2. **Expand → migrate data → contract**, in separate releases (file `07` §9). A column is removed only in a release *after* the code stopped reading it. This is what makes Vercel instant-rollback safe.
3. One migration per PR, named after the behavior (`sign_in_lockout`, `add_audit_events`), applied with `db:deploy` deliberately — never implicitly by a deploy.
4. `npx prisma generate` after every schema edit (repo gotcha), and `npx next typegen` after new routes — both belong in CI (file `10`) so forgetting is impossible.

## 2. Backward compatibility

| Surface | Compatibility contract |
| --- | --- |
| DB schema | expand/contract keeps N and N−1 app versions working simultaneously (rollback window) |
| Server Actions | **not a contract** — they may change freely between deploys; browsers refetch (build-generated action IDs invalidate cleanly). This freedom is precious; the API's existence protects it |
| REST `/api/v1` | additive-only within a major (file `03` §10); breaking = new major with overlap window |
| `attributes Json` | the one schemaless surface — governed by §9 |
| Backup format | folder/file naming is versioned by convention (`<slug>-N.jpg`, `<slug>.txt`, `_showcase/`) — any change adds a manifest version field (Phase 2 manifest) rather than silently changing shapes |

## 3. Data classification

| Class | Examples | Handling rules |
| --- | --- | --- |
| **PUBLIC** | showcase fields: names, stories, categories, attributes, photos (derived), collection identity | may appear on public pages and `/v1/showcase`; governed by the `public-items.ts` projection |
| **CONFIDENTIAL** | cost basis, valuations, comparables, sale prices, listing prices, forwarder rates, negotiation research, WhatsApp number | login-gated; API `finance:read`; **never in git** (the research-leak scrub of 2026-11-05 is the precedent — data was removed from history, not just files); never in backups' shareable text records (piece.txt carries descriptive fields only — established by design) |
| **SENSITIVE-DOCUMENT** | SKBCB certificate scans | login-gated delivery; Cloudinary restricted folder + signed URLs (Phase 5, `05` §11) |
| **SECRET** | passwords (hashes), session tokens, API tokens, Neon URL, Cloudinary keys | hashed-at-rest where possible; env-var-only; never logged (redaction list `06` §1); gitleaks-guarded |

Every backup artifact inherits the highest class of its contents: a backup folder is CONFIDENTIAL+ (hence gitignored, hence §6 encryption).

## 4. Retention

| Data | Retention | Mechanism |
| --- | --- | --- |
| Items, photos, lifecycle events, sales, valuations, comparables | **Forever** — the archive is the product | none (deletion is deliberate: drafts hard-delete; Cataloged+ are undeletable by design) |
| Social posting log | Forever (marketing history) | none |
| AuditEvent | 2 years | cron purge, Phase 4 |
| Sessions | expired + 7 days | cron purge, Phase 2 |
| API idempotency rows | 24 h | cron purge, Phase 4 |
| API tokens | until expiry/revocation; revoked rows kept 90 days for audit trail, then purged | cron, Phase 4 |
| Backups (local + offsite) | keep daily current month, then monthly for 1 year, then yearly forever | PC-side; a 3-line cleanup note in RUNBOOK — disk is cheaper than regret for the family archive |
| Logs (Vercel) | platform default | n/a |

## 5. Audit data

`AuditEvent` (defined `05` §8, lifecycle `06` §6): append-only, in-transaction with the mutation, before/after JSON diffs. It is *governance-critical* — the family's answer to "who changed the price" — so its own rules are strict: no code path updates or deletes rows; reads are login-gated; retention via cron only; never exported to PUBLIC contexts. Token actions and export runs are included; reads are not audited (proportionality).

## 6. Backup encryption & offsite storage

- **Gap today:** `backups/` lives on the family PC, gitignored (correct), unencrypted.
- **Phase 2 target:** after each backup run, an encrypted archive (`7z` AES-256 or `age` — password kept in the family's password manager, never in the repo) lands in a cloud drive (Owner's choice; Google Drive/OneDrive both fine). One command in the backup script's tail or a documented manual step — automation preference is the Owner's call.
- This yields 3-2-1-lite: PC copy + offsite copy, and Neon itself is the third (live) copy. Encryption matters because the backup contains the CONFIDENTIAL class wholesale (cost basis, every sale, every story).
- Restore drill (file `07` §8) exercises the *encrypted* path at least once a year — an untested decryption is a false backup.

## 7. Restore testing

Quarterly drill, procedure in `07` §8. Governance additions: record each drill in RUNBOOK (date, duration, surprises); a failed/surprising drill opens a `.scratch/` ticket with the same-day CHANGELOG norm. The drill is the governance — without it, "we have backups" is a belief, not a control.

## 8. Currency normalization

The schema already made the right call — governance keeps it:

- **Family finance is IDR integer** (`costBasisIdr`, `ForwarderRate.rateIdr`); **market-facing money is `Decimal(12,2)` + per-row currency** (comparables, valuations, listings, sales). Never blur the two.
- **FX is the Owner's trusted number** (PricingSetting singleton — spec story 32 deliberately rejected live APIs). Governance rule: converting between currencies happens **for reporting only**, always recording `{fxRate, fxAsOf}` alongside the derived figure (in exports, research pages, API responses) — conversion results are **never written back** over source rows. Historical rows keep their original currency and amount forever.
- If multi-currency reporting ever grows teeth (Phase 6), add a rate *history* table rather than mutating PricingSetting semantics — additive change, no re-modeling of existing rows.

## 9. Attribute template governance

`attributes Json` is shaped by `CATEGORY_TEMPLATES` (`src/lib/catalog/categories.ts`) — the single source driving entry form, validation, and rendering (already enforced). Governance for its evolution:

1. **Additive-only within a template** (new fields allowed; required-ness of *new* fields must not break existing items — validation treats missing old fields as legacy, not invalid).
2. **Renaming/removing a field = data migration** (a real `prisma` data migration touching `attributes` rows), never a silent template edit.
3. **Optional Phase 4+:** stamp `attributesTemplateVersion` on items at write time (additive migration) so old rows can be interpreted forever even as templates evolve — the archive-trust move. Cost: one column + write-path stamp; benefit: 20-year interpretability. Recommended when the first template *change* (not addition) happens; not before.
4. The API exposes `attributes` as an open object (file `04`) with the template documented — the contract is "shape = current template", matching the UI's behavior.

## 10. UNKNOWN / ASSUMPTION

- UNKNOWN: which offsite drive the family prefers (Phase 2, Owner's choice).
- ASSUMPTION: `attributesTemplateVersion` is deferred until the first real template change — flagged here so the decision is recorded, not forgotten.
- UNKNOWN: long-term item volume (tens vs hundreds). Governance rules above hold at both; only the backup size note in `07` would need revisiting at thousands of pieces.
