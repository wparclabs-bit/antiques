# 06 — Observability Plan

**Date:** 2026-11-06 · Baseline score 1.5/5 (`01_MATURITY` §3.6) — the weakest layer, and the cheapest to fix. Everything here is sized for a family app: if a proposed tool needs a tutorial, it's the wrong tool.
**Execution note (2026-11-28):** the core SHIPPED in Phase 2 — structured single-line JSON logging with redaction (`logger.ts`), edge request IDs echoed as `X-Request-Id` (`proxy.ts` + `request-id.ts`), the `AuditEvent` table, `/api/health` + the backup-staleness watch, Sentry errors-only (env-gated), and the backup report channel. Anything beyond this core (alert thresholds, dashboards) remains parked, unscheduled.

## 1. Structured logging

One new module, `src/lib/logger.ts` (Phase 2), ~60 lines, **zero dependencies** — `console` emits one-line JSON that Vercel's runtime log viewer parses natively:

```jsonc
{ "t": "2026-11-06T09:30:01.123Z", "level": "info", "module": "catalog",
  "event": "item.created", "requestId": "req_9f2c…", "itemId": "cmhx…",
  "durationMs": 210 }
```

- Levels: `debug` (off in prod by default), `info` (state changes, exports, backups), `warn` (degraded: Cloudinary retry, orphan found, rate limit hit), `error` (failures with stack).
- **Redaction list baked into the logger** (extends `c974fe6`'s URL-redaction): password hashes, session tokens, API tokens, `DATABASE_URL`/connection strings, WhatsApp numbers rendered as `wa:+62***`. Redaction is a denylist applied to known keys + a regex sweep for `postgres://`-shaped strings — the dump-leak lesson generalized.
- Events logged at the **use-case layer** (domain truth) and **adapter layer** (transport details), never twice for one thing.

## 2. Request IDs

- Source: `x-vercel-id` header when present (Vercel already correlates platform-wide), else `crypto.randomUUID()`.
- Propagation: read once per request in a small helper; every log line carries it; every problem+json error returns it as `requestId`; response header `X-Request-Id` set on API responses.
- Payoff: "the piece page errored around 14:02" → one search in Vercel logs → the exact stack. This is the single highest-value hour in this plan.

## 3. Tracing

**Not adopted** (recorded decision). Serverless single-app + logs with request IDs covers correlation; OpenTelemetry adds SDK weight and config for data nobody at family scale will read. Revisit only in Phase 6/SaaS. The two places that would benefit from spans — export and backup — instead get **explicit start/end/failure log events** with durations, which is 90% of the value for 1% of the cost.

## 4. Metrics

No metrics pipeline (no Prometheus/Grafana — wrong scale). Metrics come from three existing surfaces, named here so dashboards have vocabulary:

| Metric | Source |
| --- | --- |
| Request volume, 4xx/5xx counts, p95 duration | Vercel Observability tab (built into the project) |
| DB CPU, storage, connection count | Neon console |
| Domain counters (items by state, photos, exports run) | log events; `GET /api/health` carries a tiny summary |

## 5. Error tracking

**Sentry (free tier), errors only** — recommended in Phase 2, deliberate minimalism:

- Next.js SDK configured for server + browser, release = git SHA, no session replay, no performance tracing (that's the tracing decision again), 90-day retention.
- Alert rule: new/regexpatching issues → Owner email. The showcase has anonymous visitors who will never email the family — browser-side errors are otherwise invisible.
- Alternative recorded: skip Sentry and rely on logs if the Owner prefers zero new vendors. The cost of skipping is blind client-side errors; the cost of taking it is one more account. Recommend taking it.

## 6. Audit events

Distinct from logs — these are **business facts** (file `05` §8): `AuditEvent` table, written by use-cases in-transaction, append-only, 2-year retention. They answer "who changed what, when" with before/after diffs and are the backbone of family trust ("did the price get changed?"). Queried via a simple Settings → Activity page (Phase 2 stretch; table + writes are the Phase 2 core). Token lifecycle and export runs are audit events; photo uploads/reorders are log events (too chatty for the audit table).

## 7. Cloudinary failure tracking

Today a failed upload surfaces as a form error and evaporates. Target (Phase 2, cheap):

- Every Cloudinary failure logs `warn`/`error` with `module:"photos"` + counts toward a daily tally in the log stream.
- The maintenance cron (file `07` §7) reconciles DB `Photo.publicId`s against Cloudinary's resource list per folder prefix and logs the **orphan report** (either direction: DB-row-without-asset, asset-without-row).
- Failure pattern that matters: `uploadFailed > 3 in 24h` → alert (§10).

## 8. Export tracking

Exports (photos-zip, listing-kit, backup) emit a start/success/failure event triplet with `itemCount`, `durationMs`, `bytes`, `requestId`. The audit table gets one row per **export run** (actor + kind + item ids) — exports hand sensitive pricing data to whoever runs them; that's an audited fact. Empty-zip → 404 remains (shipped `c974fe6`) and logs `warn`.

## 9. Backup tracking

- The backup script already writes sequenced folders (`backups/<date>-NN/`). Phase 2 adds a `manifest.json` (file list + sizes + sha256 + pg_dump version + row counts of key tables) inside each folder.
- `GET /api/health` reports `lastBackupAt` (read from the newest manifest) — making backup staleness a queryable fact, not a memory.
- Alert if newest manifest is > 48 h old (§10).

## 10. Alert thresholds

Delivered as: Vercel deploy-failure emails (built-in) + Sentry alerts + **one daily maintenance cron** that runs the staleness checks and logs/emails via the simplest channel available. No PagerDuty, no on-call — a family app's incident response is "the Owner's phone".

| # | Signal | Threshold | Action |
| --- | --- | --- | --- |
| 1 | Deploy failure | any | Vercel email → RUNBOOK §deploy (rollback or fix-forward) |
| 2 | 5xx rate | > 5/min sustained 10 min | Sentry/Vercel alert → investigate logs by requestId |
| 3 | Backup staleness | newest manifest > 48 h | cron alert → run backup (this catches "the PC was off") |
| 4 | Cron itself failing | any failure of `/api/cron/maintenance` | Vercel cron failure log + health endpoint shows stale timestamp |
| 5 | Cloudinary errors | > 3 in 24 h | warn → check Cloudinary status/console |
| 6 | Export failures | > 2 in 24 h | warn → usually a photo 404; reconcile job reports it |
| 7 | Sign-in lockouts | > 5 lockouts/day | warn → someone is knocking (batch A2 makes this visible) |
| 8 | Neon storage | > 80% of plan | Neon dashboard watch item (manual; growth is glacial) |

## 11. Dashboards

Three views, all existing tools, zero new infrastructure:

1. **Vercel project page** — traffic, errors, deploy history (the operational home page).
2. **Neon console** — storage, connections, query performance.
3. **`/api/health`** (public, JSON, no sensitive data): `{ status, db: "up", cloudinary: "configured", lastBackupAt, items: { byState: {...} } }` — the family's single bookmark. An uptime pinger (UptimeRobot or similar, free) hits it every 5 min and emails on absence — that's the availability monitor.

## 12. Incident response

Aligned with RUNBOOK's tone; formalized as a loop:

1. **Detect** — one of §10's alerts, or the family reports (now anchored by `requestId`).
2. **Assess** — data loss? (→ step 5) broken feature? (→ step 3) broken deploy? (→ step 4). Timebox assessment to 15 minutes; Vercel rollback is one click, so bias to revert-first when prod is broken.
3. **Fix forward** — patch on main, deploy, smoke-check (the established habit).
4. **Roll back** — Vercel instant rollback to last-good deployment; safe because migrations follow expand/contract (file `07` §9) so old code runs on the new schema.
5. **Restore** — file `07` §8 drill procedure; only path for data loss.
6. **Postmortem** — a `.scratch/<incident>/` ticket, same-day CHANGELOG line, and (per repo norm) a fix or a documented acceptance. No blame — the family is the on-call.
