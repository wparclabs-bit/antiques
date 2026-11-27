# 00 — Target Architecture

**Status:** Proposed (2026-11-06) — awaits Owner acceptance, like every doc in this pack.
**Execution note (2026-11-28):** the target was reached in practice — ADR-0005 accepted (2026-11-07) and this pack's Phases 1–4 executed (hardening batches A–F, observability core, the read API, the 21-endpoint write surface — Owner-accepted on production 2026-11-17). The pack's plan files stay as the record of how it was decided.
**Scope:** the current product only — a private family antiques cockpit + a public showcase. Nothing here invents a SaaS.
**Grounded in:** the code at commit `fa02473` (15 Prisma models, 50 Server Actions in 10 `"use server"` seams, 3 ZIP route handlers, `src/lib/**` with 13 modules, 211 passing tests).
**Reading order:** this file → `01_MATURITY` → `02_ADR` → the plans (`05`–`10`) → `11_MIGRATION_ROADMAP`.

---

## 1. The system in one paragraph

One Next.js 16 deployment on Vercel (`sin1`) holds two surfaces with opposite trust postures: an anonymous **Showcase** (`/`, `/piece/<slug>`, `/category/<slug>` — edge-cached under the `showcase` tag, reading items only through the `public-items.ts` privacy projection) and a session-gated **family Cockpit** (`/family/**` — never cached, every read per request). All writes flow through 50 Server Actions guarded `requireUser()`-first; Prisma 7 over a Neon Postgres database; photos as Cloudinary originals with derived delivery URLs; one role only (ADR-0003); the export gate (ADR-0002) binds international listings to the SKBCB certificate pair. One deliberate out-of-deployment tool: `npm run backup` on the family PC.

```
                        ┌──────────────────────────────────────────────┐
  Visitor (anon)  ────▶  │  SHOWCASE pages   "use cache" → showcase tag │
                        │  / · /piece/<slug> · /category/<slug>        │
                        │        reads ONLY via public-items.ts        │
                        ├──────────────────────────────────────────────┤
  Family (session) ───▶ │  COCKPIT /family/**   never cached           │
                        │  proxy.ts cookie-presence gate (edge)        │
                        ├──────────────────────────────────────────────┤
  Future tool/token ──▶ │  REST /api/v1  (Phase 3 read-only, 4 write)  │
                        └───────────────┬──────────────────────────────┘
                                        │ one shared core below the line
        ┌───────────────────────────────▼───────────────────────────────┐
        │  Server-Action seams (10 modules) + future REST adapter       │
        │  application/use-case layer (orchestration, authz, tx, audit) │
        │  domain policy layer (pure: lifecycle, gates, floors, math)   │
        │  infrastructure (Prisma/Neon · Cloudinary · revalidate · zip) │
        └───────────────────────────────────────────────────────────────┘
```

## 2. Decision: modular monolith (kept, strengthened)

Three options were weighed. The deciding test — *"can you name a concrete pressure that only separate deployables relieve?"* — fails for every candidate here.

| Option | What it means | Verdict |
| --- | --- | --- |
| **A. Modular monolith** (today) | One deployable; domain partitioned into modules; module walls are import-discipline, not network hops. | **Keep.** Modules already exist and are uniform (`actions.ts` seam per module). |
| B. Service-oriented (2–3 services: showcase / cockpit API / jobs) | Separate deployables, separate scaling, network auth between them. | **Rejected.** Single-digit users, ~40–100 items, one region. Services would add: cross-service auth, distributed failure modes, two CI/CD pipelines, no benefit — scaling need is zero (Vercel serverless already scales the monolith horizontally). |
| C. Microservices / event-driven (queue + workers) | Per-domain services, message bus, eventual consistency. | **Rejected.** No domain boundary in this schema wants asynchronous ownership (item + photos + listing + sale are one family's story, updated by one human at a time). A queue would break the "record it while I look at it" UX the cockpit is built on. Revisit only if marketplace auto-publishing (ADR-0001 conversation, parked) becomes real — and even then, one background worker beats microservices. |

**Strengthening** (this pack's only structural ask): the seams stay, but orchestration moves *under* the seams so two adapters can share it — see §4.

## 3. Recommended layering

Five layers, mapped onto what already exists. Nothing is rewritten; the map makes the implicit explicit.

| Layer | Lives in | Today | Target |
| --- | --- | --- | --- |
| **UI adapter** | `src/app/**`, `src/components/**` | RSC pages + client forms (`useActionState`) | Unchanged. Pages never touch Prisma directly (already true for writes; read-model types come from the action modules). |
| **Server-Actions adapter** | `src/lib/<m>/actions.ts` with `"use server"` | Thin-ish: guard → validate → orchestrate inline → revalidate | Stays thin: parse FormData → call **use-case** → map error to `ActionState` → revalidate. No Prisma calls left in this layer (see §4). |
| **REST adapter** (new, Phase 3–4) | `src/app/api/v1/**/route.ts` | — (doesn't exist) | Same shape as the actions adapter: authenticate token → parse JSON → call the **same use-case** → map error to problem+json. Never duplicates business rules. |
| **Application / use-case layer** | `src/lib/<m>/service.ts` (new files) | Inline inside `actions.ts` | Named exported functions, `Promise`-returning, framework-free: no `"use server"`, no `cookies()`, no `redirect()`, no `revalidate*`. They take a `SessionUser` (or token principal) as an argument, run one transaction's worth of work, return typed results / throw typed errors. |
| **Domain policy layer** | `lifecycle/lifecycle.ts`, `listings/floors.ts`, `shipping/estimates.ts`, `catalog/validation.ts`, `catalog/categories.ts`, `catalog/slug.ts`, `attention.ts` | Pure functions already | Keep pure — zero I/O, zero Next imports. This is the layer tests cover hardest and where mutation testing would someday pay. |
| **Infrastructure adapters** | `db.ts` (Prisma/Neon), `photos/cloudinary.ts`, `revalidate.ts`, `export/kit.ts`, `backup/plan.ts` | Already adapter-shaped | Keep. One rule added: side-effectful infra (Cloudinary, zip) is always called from the use-case layer *after* the DB commit, never mid-transaction (§5). |

Dependency rule (§6) says which way arrows point; this table says what each layer may use.

## 4. The one structural upgrade: extract use-cases under both adapters

**Today:** `actions.ts` mixes three jobs — HTTP-form concerns (FormData, `ActionState`, revalidate), authorization (`requireUser`), and orchestration (transactions, Cloudinary calls, lifecycle writes). That's fine while Server Actions are the only adapter, and it's why the code is testable (tests call actions directly).

**Problem it will hit:** the REST adapter (ADR, file `02`) would have to either call the actions (bringing FormData/cookie/revalidate semantics into a JSON world) or re-implement the rules (the classic drift trap — the export gate needed *three* seams to close a loophole exactly because rules lived at the seam).

**Target shape** (per module, e.g. `catalog`):

```
src/lib/catalog/
  actions.ts      ← "use server" adapter: FormData ⇄ use-case, revalidate, redirect
  service.ts      ← NEW: use-cases, e.g. createItem(user, input): Promise<ItemDetail>
  validation.ts   ← pure policy (already exists)
  categories.ts   ← pure policy (already exists)
  slug.ts         ← pure policy (already exists)
```

Extraction order follows traffic, not theory: start with the modules REST v1 will expose (read-only Phase 3: showcase/public-items, catalog reads, valuation/comparable/listing reads), then write-surface modules (Phase 4). The `actions.ts` files keep their exact signatures and behavior — the UI does not change; only *what the action delegates to* changes. Tests keep calling the actions (integration truth) and additionally call `service.ts` (unit truth).

**Trade-off stated plainly:** one more file per module and one more indirection hop. Justified only because a second adapter (REST) arrives; without the API, this refactor would be ceremony — which is why it is scheduled *with* Phase 3, not before.

## 5. Transaction boundaries

Rule: **one use-case call = one DB transaction, at most.** Postgres is the only transactional resource; everything else is compensated after commit.

| Resource | Transactional? | Discipline |
| --- | --- | --- |
| Neon Postgres (Prisma) | Yes | `prisma.$transaction` inside the use-case when >1 aggregate mutates (item + lifecycle event + gate fields already go together; sale + item state likewise). Single-row writes need no explicit tx. |
| Cloudinary upload (photos, SKBCB scans, hero) | **No** | Upload *after* the item row is committed; a failed upload leaves a DRAFT without photos — recoverable in the UI today, so no queue is needed. Failure must be logged + counted (file `06`). |
| Cloudinary delete (photo removal, draft delete) | **No** | Delete-after-commit, then reconcile orphans (file `07` §7). Never the reverse order for creates. |
| Cache invalidation (`revalidate.ts`) | No (best-effort by nature) | Stays at the *adapter* layer (actions do it today; REST adapter will too) — invalidation is a presentation concern, not domain logic. |
| ZIP export / backup | No | Read-only pipelines over committed data; already tolerate partial failures (empty-zip → 404 shipped in `c974fe6`). |

The known hole this closes: today a catalog action uploads to Cloudinary *and* writes rows in one flow with no ordering guarantee. Target rule — **DB first (state), side effects after commit (assets), reconciliation as the safety net.** No distributed transaction, no outbox pattern; at family scale a daily orphan report beats an outbox (complexity trade-off recorded in file `07`).

## 6. Authorization boundaries

Four seams, one source of truth:

1. **Edge** — `src/proxy.ts`: cookie *presence* only, `/family/:path*` (fast UX gate, no trust).
2. **Page** — every `/family` page resolves `getSessionUser()` per request (dynamic via `connection()`), cockpit never cached.
3. **Action** — every mutating action's first statement is `requireUser()`/`requireOwner()` (verified uniform across all 50).
4. **REST (future)** — token auth (file `05` §5) resolving to a principal object.

Target rule: authorization decisions are expressed as **policy functions in the use-case layer**, not scattered guard calls. Today one role (ADR-0003) makes this trivial — `requireUser` is the whole matrix, and the *real* boundary is the privacy wall (`public-items.ts` select projection: cost basis, SKBCB, valuations, comparables, listings, sales never fetched, not merely hidden). Preserve that wall untouched; the REST public-showcase endpoints (Phase 3) must reuse the same projection, not a copy. When API tokens arrive, the principal (`user` vs `token` + scopes) is an argument to the same use-cases; scopes are checked once, in one place (`src/lib/auth/api-auth.ts`, new in Phase 3). **Do not** build a role matrix, per-field ACLs, or row-level security now — one role, three seams, one projection is the correct amount of machinery for a family app.

## 7. Observability boundaries

Today there is none beyond Vercel's platform logs — that's the weakest layer (file `01` scores it 1.5/5). Target boundaries, kept small:

- **Logging** — one `logger.ts` (new, Phase 2): single-line JSON `{time, level, module, event, requestId, …context}` via `console`, which Vercel parses natively. Redaction list baked in (password hashes, session tokens, API tokens, Neon URLs — extends the `c974fe6` URL-redaction work).
- **Request IDs** — from `x-vercel-id` when present, else `crypto.randomUUID()`; stamped into every log line and returned as `X-Request-Id`, so "the family saw an error at 14:02" becomes one grep.
- **Audit events** — a new `AuditEvent` append-only table (Phase 2 migration) written by the use-case layer for every state change: actor, action, resource, before/after diff, requestId. This is the *domain* observability (who catalogued what, who flipped a listing) — distinct from logs (plumbing) and from `LifecycleEvent` (item story only).
- **Health** — `GET /api/health` (Phase 2): process-alive + one `SELECT 1` + Cloudinary-configured flag; public, no data. Feeds any uptime pinger.
- **Tracing** — **deliberately not adopted** at this scale. OpenTelemetry across a serverless single-app adds runtime cost and config for data you can get from logs + Vercel metrics. Revisit only in Phase 6/SaaS.

## 8. Dependency rule

Arrows point inward; the domain never knows which adapter called it.

```
UI adapter ─┐
Actions  ───┼─▶ use-cases ─▶ domain policy ◀── infrastructure adapters
REST     ───┘      │                                  ▲
                   └──────────────────────────────────┘
              use-cases orchestrate infra; infra never imports use-cases
```

Concretely enforced today by convention and largely already true:

- `service.ts` / policy modules must not import `next/headers`, `next/navigation`, `next/cache`, or read `cookies()`.
- `actions.ts` and `route.ts` must not import `@/lib/db` directly once their module has a `service.ts` (the extraction checklist in file `11`, Phase 3–4).
- Only `db.ts` constructs the Prisma client; only `photos/cloudinary.ts` speaks Cloudinary.
- No module imports another module's `actions.ts` (cross-module work goes use-case → use-case or shares policy).

Enforcement option: `eslint-plugin-boundaries` or a tiny import-lint rule in Phase 3 — cheap, optional, mark as "nice-to-have".

## 9. What should remain simple (guard list)

These are strengths; the roadmap protects them:

1. **One deployable, one region, zero queues, zero containers in production.** (Local Docker stays for dev/tests/backup.)
2. **Server Actions as the UI write path** — forms post, action validates, revalidates, done. Do not migrate the UI to fetch+REST; that would trade framework guarantees (encrypted action IDs, Origin binding, progressive enhancement) for ceremony. ADR file `02` fixes this decision.
3. **One role.** Authentication is the gate; the privacy projection is the wall.
4. **Pure domain math beside the seam** (floors, estimates, lifecycle) — no port/adapter ceremony around them; they're already hexagonal-enough.
5. **The editable-tables pattern** (ForwarderRate, Marketplace, PricingSetting, ShowcaseSetting as Owner-editable rows) — keeps shipping real changes out of code.
6. **The backup tool running on the family PC** — serverless would fight it; ADR-worthy as-is.
7. **Vitest with a real test database**, TDD-first repo norm.

## 10. What should be upgraded (and nothing else)

| # | Upgrade | Why | Where |
| --- | --- | --- | --- |
| 1 | Use-case extraction under both adapters | second adapter arrives; kills rule-drift | Phase 3–4 |
| 2 | Structured logs + request IDs + health endpoint + audit table | blind today | Phase 2 |
| 3 | REST `/api/v1` (read-only → write) | stable external contract, tooling, learning value | Phase 3–4 |
| 4 | API tokens + scopes + rate limiting + idempotency keys | safe write surface | Phase 4 |
| 5 | Hardening batches A–F (already planned) | scrypt params, lockout, headers, hygiene | Phase 1 |
| 6 | Backup manifest verification + encrypted offsite copy + restore drill | backup exists, restore never rehearsed | Phase 2/5 |
| 7 | Maintenance cron (session purge, expired-token purge, orphan report) | hygiene jobs need a clock | Phase 2/5 |
| 8 | CSP + Cloudinary sensitive-asset lockdown (certificates folder) | public-CDN originals include the certificate scan | Phase 5 |

## 11. Family-scale vs SaaS-grade — the line

| Concern | This system (family) | Would be needed for public SaaS / external platform |
| --- | --- | --- |
| Tenancy | One family, one role | Org/user model, invitations, per-tenant data isolation, RLS |
| Auth | Sessions + TOTP (Phase 5, optional) | Full auth provider, email flows, SSO, per-tenant policies |
| API | `/api/v1`, token-per-device, scopes | Public developer program, OAuth apps, webhooks, SLAs |
| Rate limiting | DB-counter per token | Edge/Redis global limiter (Upstash), abuse detection |
| Billing/quotas | None | Metering, plans, dunning |
| Observability | JSON logs, Sentry, audit table, uptime ping | OTel tracing, SLOs, on-call, per-tenant dashboards |
| Jobs | 1 daily maintenance cron | Queue + workers + retries + DLQ |
| Multi-region | sin1 only | Replication, failover, data-residency |
| Compliance | Family privacy wall | GDPR DPAs, SOC2-style audit trail, retention tooling |

Every Phase-6 item in file `11` sits on the right-hand column; nothing there is planned work.

## 12. UNKNOWN / ASSUMPTION register

Status recorded 2026-11-07 (Step-3 entry criterion ⑤, file `13` §3): each open ASSUMPTION names its owner and due point. Nothing rides silently on an unverified assumption.

| Mark | Item | Status |
| --- | --- | --- |
| ASSUMPTION | Vercel Hobby allows 1–2 cron jobs (daily granularity); fallback = GitHub Actions scheduled workflow calling `/api/cron/*` with a secret. | **CLI-verified 2026-11-07** — `vercel cron ls` works on this project (feature accessible, 0 slots used); final empirical proof lands when PR 9's vercel.json cron config deploys. Fallback (GH Actions) stands. |
| ASSUMPTION | Neon free-plan point-in-time restore retention is ~1 day (file `07` §10 sets RPO from it). | **RESOLVED 2026-11-07 (Owner, console screenshot): free-plan history retention = 6 hours.** RPO stays 24 h (daily backup); PITR is a 6-hour bonus, not the recovery plan. |
| ASSUMPTION | All Cloudinary originals (incl. `antiques/certificates` SKBCB scans) are reachable via unsigned CDN URLs — audit lead ③. | **Open — Owner to verify** in the Cloudinary console; gates Phase 5 scope only (not Phase 2 code). If already restricted, the signed-delivery task shrinks to verification. |
| DECISION | Offsite drive for the encrypted backup copy (file `08` §6). | **RESOLVED 2026-11-07 (Owner): Google Drive via rclone; the age-encrypted archive only — Drive never sees plaintext.** Setup steps in RUNBOOK §4. |
| DECISION | Sentry errors-only vs documented skip (file `06` §5). | **RESOLVED 2026-11-07 (Owner): YES — free tier, errors only, requestId as a tag.** DSN is env-gated; account setup steps in RUNBOOK. |
| DECISION | Uptime pinger (free tier) vs documented skip (file `06` §11). | **RESOLVED 2026-11-07 (Owner): YES — UptimeRobot free, 5-minute interval against /api/health.** Setup steps in RUNBOOK. |
| UNKNOWN | Whether the family wants email at all (password reset today = seed/reset via PC + DB, documented in RUNBOOK). Blocks nothing; Phase 6 only. | Parked — no due date; revisit on demand. |
| UNKNOWN | Marketplace auto-publishing appetite (ADR-0001 conversation). Shapes nothing in Phases 0–5. | Parked — no due date; revisit on demand. |
