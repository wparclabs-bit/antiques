# 01: Move the cockpit under /family

**What to build:** The ADR-0004 restructure, done first so everything after builds on the
new addresses. Every cockpit route moves under `/family`: the dashboard `/` → `/family`,
`/items`, `/items/new`, `/items/[id]`, `/items/[id]/edit`, `/sales`, `/clearance`,
`/export` (and its `/export/download` route), `/items/[id]/listing-kit`, `/settings`,
`/login` → `/family/login`. The nav (`app-nav`) and every internal link follow. The login
guard and post-login redirect point at `/family/login` / `/family`. All `revalidatePath`
calls are updated so server actions still refresh the right pages. The cockpit layout
(nav shell) moves to `/family/layout.tsx`; the root layout stays a shared shell. Until
ticket 04 lands, `/` shows a simple interim placeholder ("The Showcase is coming soon"
+ a working "Family login" link) so the app is coherent at every commit.

**Blocked by:** None (can start immediately — after the pass-2 work is committed, see spec Pre-flight).

**Status:** ready-for-human

- [x] All cockpit pages and route handlers live under `/family/*` at their new addresses
- [x] `requireUser` redirects to `/family/login`; signing in lands on `/family`
- [x] Every `revalidatePath` target updated; server actions still refresh the correct pages
- [x] Interim placeholder at `/` with a working "Family login" link
- [x] Full test suite passes; typecheck, lint, build clean
- [x] Browser pass: sign in and visit every cockpit page at its new address; old `/items` etc. correctly 404

## Comments

**2026-10-31 (agent):** Implemented. Commit `292c7ee`, deployed to production, smoke-tested with curl:
`/` → 200 (placeholder, title "Our Indonesian Antiques"); `/family` → 307 → `/family/login` (proxy gate);
`/family/login` → 200; old `/items` → 404. 136 tests green; typecheck/lint/build clean.

Details worth recording:
- **`src/proxy.ts` was the real gate** — Next 16 middleware at the src root (not per-page redirects alone).
  Its matcher is now `["/family", "/family/:path*"]`, so `/` is genuinely public and the gate never fires there.
- Typed-route generics moved with the files: `PageProps<"/family/items/[id]">`, `LayoutProps<"/family">`;
  stale `.next/dev` types had to be cleared (`rm -rf .next && npx next typegen`) before typecheck went green.
- Root layout is now a pure shell (fonts + body); `AppNav` + the phone bottom-bar clearance moved to a new
  `src/app/family/layout.tsx`. `not-found.tsx`'s "Back to the Catalog" now points at `/family`.
- One-time fix needed in ESLint config: ignore `.claude/**` (local agent tooling was being linted).
- The interim placeholder carries the collection name the Owner chose in the grilling:
  "Our Indonesian Antiques" (Settings-editable once ticket 02 adds the Showcase section).

**Remaining for the human:** the browser pass above — sign in at the new `/family/login`, tap through
Catalog / Add / Sale log / Export / Clearance / Settings on desktop and phone.

**2026-11-04 (Owner):** Accepted on Vercel — signed in at `/family/login` and tapped through at the
new addresses; looks right.

