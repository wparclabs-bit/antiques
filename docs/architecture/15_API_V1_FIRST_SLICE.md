# 15 — API v1 First Slice: the Phase 3 Read-Only Proof

**Date:** 2026-11-07 · **Executes:** ADR-0005 (accepted) · **Precondition:** Phase 1 (PRs 1–5) and Phase 2 observability core landed (logger, request IDs, `AuditEvent`).
**Goal:** prove the two-adapters-one-use-case architecture with **zero write-side effects** — every endpoint below is a GET. If the slice works, Phase 4 (writes) is plumbing; if it can't work, we learn it on reads, where nothing can be corrupted.
**Execution note (2026-11-28):** EXECUTED as Phase 3 — token foundation, the read-only slice with keyset cursors + finance stripping, contract/authz/error-shape suites, then the finance read surface (commits `0b53eb9` → `6b7cc81`). The two-adapters-one-use-case shape held.

## 1. The five endpoints

| # | Endpoint | Auth | Source of truth | Notes |
| --- | --- | --- | --- | --- |
| 1 | `GET /api/health` | none (public, no data) | new `src/lib/health/service.ts` | Ops endpoint, not in `04_OPENAPI.yaml`'s token surface: `{ status, db: "up"\|"down", cloudinary: "configured"\|"unset", lastBackupAt, items: { byState } }` — feeds the uptime pinger and backup-staleness alert (`06` §9/§11) |
| 2 | `GET /v1/showcase` | none — public | existing showcase reads | `security: []`; the landing payload (identity, top picks, category counts) — **same projection, same `showcase` tag cache semantics** as the page (`s-maxage=60, stale-while-revalidate=300`) |
| 3 | `GET /v1/items` | token, `catalog:read` | `catalog/actions.ts` list read → `catalog/service.ts` | Filters `state, category, fiftyYearsOld, q`; sort allowlist; cursor pagination (`limit` ≤ 100); **finance stripping** (cost basis omitted + `_omitted:["finance"]` without `finance:read`) |
| 4 | `GET /v1/items/{id}` | token, `catalog:read` | `catalog/actions.ts` detail read → `catalog/service.ts` | Full item + SKBCB status (compliance data — always visible, not finance) + 404 as problem+json |
| 5 | `GET /v1/items/{id}/photos` | token, `catalog:read` | photo read from `ItemDetail` composition | Ordered by `position`; `deliveryUrl` = the same derived Cloudinary URLs the showcase serves |

**Deliberately NOT in this slice:** every write; `comparables`/`valuations`/`sales`/`listings` reads (slice 2 — they're `finance:read` and trivial once the extraction pattern exists); `exports` (Phase 4); rate-limit counters (Phase 4 — the slice carries the `RateLimit-Policy` header only); Idempotency-Key (reads need none).

## 2. Use-case extraction required (the actual refactor)

The slice touches exactly **two modules**. This is the whole Phase-3 extraction for slice 1:

### 2.1 `src/lib/catalog/service.ts` (new)

Move the read orchestration out of `catalog/actions.ts` into framework-free functions. The actions keep their exact signatures — they now **delegate**; FormData parsing, `ActionState` mapping, `revalidateItemPages()` and redirects stay in the adapter layer.

```ts
// service.ts — no "use server", no cookies(), no revalidate*, no redirect()
export type Principal = { kind: "user"; user: SessionUser } | { kind: "token"; row: ApiTokenRow };

export async function listItems(principal: Principal, q: {
  state?: ItemState; category?: ItemCategory; fiftyYearsOld?: boolean;
  q?: string; limit: number; cursor?: string; sort: string;
}): Promise<ItemListItemPage>;            // keyset: (createdAt, id), default createdAt:desc

export async function getItem(principal: Principal, id: string): Promise<ItemDetail>;
export async function listItemPhotos(principal: Principal, id: string): Promise<Photo[]>;
```

Scope enforcement lives **here** (one place): `catalog:read` required; the DTO mapper strips finance fields for principals without `finance:read`. The list/detail/photos reads themselves are already pure Prisma reads inside the actions — the move is mechanical, and `public-items.ts` is **not** touched (it keeps guarding the showcase; the API's public `/v1/showcase` path reuses it as-is).

### 2.2 `src/lib/showcase/service.ts` (new)

Composes the existing pure reads — `showcase/settings.ts`, `top-items`, `public-items.ts` — into `getShowcaseLanding()`. Almost no logic moves; the value is naming the seam so the route handler and the page share one function.

### 2.3 Supporting infrastructure (one-time)

- `ApiToken` model + migration (hash-only storage, `prefix`, `scopes[]`, `expiresAt?`, `lastUsedAt`, `revokedAt?`) — additive, expand-only.
- `src/lib/auth/api-auth.ts` — `Authorization: Bearer antq_v1_…` → SHA-256 lookup → `{ kind: "token", row }` principal + scope check; `401 UNAUTHENTICATED` / `403 FORBIDDEN` as problem+json.
- Settings UI: mint-once display, list with `lastUsedAt`, revoke (this is cockpit UI work, not API work).
- `src/lib/api/problem.ts` (tiny): problem+json builder with `requestId` (required by `04`'s `Problem` schema) + `X-Request-Id` echo.
- `src/proxy.ts` is **untouched** — it matches `/family/:path*` only; `/api/v1` does its own auth in the handler. Verified as part of the slice.

### 2.4 Adapter shape (every route, identical skeleton)

`authenticate → parse/validate query (allowlists, 422 on anything else) → call service → map errors → ETag + headers → JSON`. Route handlers never import `@/lib/db` — the lint-able dependency rule from `00` §8 starts here.

**ETag discipline (the `03` §10 caveat, applied from day one):** item detail = weak hash of the row's `updatedAt`; the items list = hash over the **returned page** (rows' `updatedAt` + cursor) — **no aggregate query**; `/v1/showcase` rides the same cache-tag revalidation the page uses, so a cockpit mutation busts page and API together.

## 3. PR breakdown

| PR | Title | Scope | Acceptance |
| --- | --- | --- | --- |
| **3.1** | `api: ApiToken model + token auth + /api/health` | migration, `api-auth.ts`, `problem.ts`, Settings token UI, health route + service | token round-trip tests (hash lookup, scope reject, revocation immediate); health JSON shape test; Settings mint-once flow smoke |
| **3.2** | `api: read-only v1 slice (showcase, items, item, photos) + use-case extraction` | `catalog/service.ts`, `showcase/service.ts`, actions delegate, 4 route handlers, finance-strip mapper | all 4 token endpoints respond per `04_OPENAPI.yaml`; `curl` examples below pass; **action suites unchanged and green** (UI byte-identical); 304 on `If-None-Match`; finance stripped without scope |
| **3.3** | `api: contract tests + OpenAPI CI gate` | verify workflow gains redocly lint + ajv response validation; error-shape suite (401/403/404/422, all carrying `requestId`); authz sweep extended to `/api/v1/**`; Prisma query-count spy on the list read (no aggregate ETag query) | CI red on any spec/code drift; sweep proves every route rejects anonymous callers |

## 4. Smoke script (the slice's demo, one terminal)

```bash
TOK=$(curl -s -X POST … )              # minted once in Settings → copy
BASE=https://antiques-nine.vercel.app
curl -s $BASE/api/health | jq .status                          # "ok"
curl -s $BASE/api/v1/showcase | jq .collectionName             # public, no token
curl -s -H "Authorization: Bearer $TOK" "$BASE/api/v1/items?state=SOLD&limit=5" | jq '.meta'
curl -s -H "Authorization: Bearer $TOK" $BASE/api/v1/items/<id> -o /dev/null -D - | grep -i etag
curl -s -H "Authorization: Bearer $TOK" -H "If-None-Match: <etag>" $BASE/api/v1/items/<id> -o /dev/null -w "%{http_code}\n"   # 304
# token WITHOUT finance:read:
curl -s -H "Authorization: Bearer $TOK2" $BASE/api/v1/items/<id> | jq '._omitted'   # ["finance"]
```

## 5. Rollback & risk

- **No behavior risk to the UI:** actions delegate but keep signatures; the 211 action suites are the regression tripwire — they must pass *unmodified*.
- **Migration risk:** `ApiToken` is additive/expand-only; Vercel instant rollback is safe at every PR.
- **Privacy risk (the one that matters):** finance stripping and the `catalog:read` gate get dedicated tests before any real token exists; `public-items.ts` is reused, never forked.
- **Reversal per ADR-0005:** if the slice sits unused after 6 months, stop here — the read-only surface stays, Phase 4 never happens, and the extracted use-cases keep their value either way.
