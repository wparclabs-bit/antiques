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

**Status:** ready-for-agent

- [ ] All cockpit pages and route handlers live under `/family/*` at their new addresses
- [ ] `requireUser` redirects to `/family/login`; signing in lands on `/family`
- [ ] Every `revalidatePath` target updated; server actions still refresh the correct pages
- [ ] Interim placeholder at `/` with a working "Family login" link
- [ ] Full test suite passes; typecheck, lint, build clean
- [ ] Browser pass: sign in and visit every cockpit page at its new address; old `/items` etc. correctly 404
