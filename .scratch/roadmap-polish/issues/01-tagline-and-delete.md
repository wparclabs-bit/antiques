# 01: Unset tagline shows nothing + Owner-only Delete Item

**Type:** task
**What was built:** The first two idea-parking-lot features, built through the
first dynamic workflow (one sequential builder subagent escalating Owner
decisions mid-run; deterministic gates — the run's own artifact report is the
long form). **Tagline-when-unset**: the hero renders nothing when no tagline
is set (spec-conformant at last); the Settings input no longer pre-fills the
default text; DEFAULT_TAGLINE dropped. The Owner clears the stored EN line in
Settings themselves. **Delete Item**: Owner-only, DRAFTS ONLY (refuses every
other state — the Catalog stays an archive), hard delete (satellites cascade,
Cloudinary originals destroyed best-effort), type-the-name guard verified
server-side and in the UI, no schema change. Owner decisions taken via
workflow escalations (recorded verbatim in the run's reports).

**Blocked by:** None.

**Status:** done

- [x] Unset tagline renders nothing publicly; Settings input empty when unset
- [x] Delete Item: Owner-only, Drafts only, hard delete, name-typed guard
- [x] Full gates green (201/201 tests, tsc, lint, build — via the workflow,
      then independently re-verified by the main agent)
- [x] Deployed; Owner verified both on Vercel

## Acceptance

**2026-11-05 (Owner):** "Thanks its done from my side, both are ok."

## Comments

**2026-11-05 (agent):** Built by the dynamic workflow run
dwfrun-fe082266… (first attempt errored at the gates — Windows cannot spawn
npm shims; fixed by invoking node + the tools' JS entrypoints directly and
amending the run, which salvaged both built features from cache). The run's
second conclusion ("gates still red") was itself a script artifact — the
evidence line showed the lint fix round passing; the main agent re-ran all
gates independently before committing (8fc1f5c).
