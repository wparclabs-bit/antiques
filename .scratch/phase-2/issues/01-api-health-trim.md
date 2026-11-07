# Ticket: trim public /api/health to the minimum

Status: done (2026-11-07)
Priority: low (Phase 2 follow-up; logged 2026-11-07, non-blocking)
Source: Phase 2 review (Owner directive: "trim public /api/health to
{status, db, cloudinary}; move lastBackupAt + items.byState behind auth or
a cockpit view")

## Why
/api/health is public by design (uptime pinger + liveness), but it currently
also serves items.byState counts and lastBackupAt. Counts are harmless-ish
but are public data the Showcase does not expose; lastBackupAt on the
platform is always null anyway (manifests live on the PC). Minimum public
surface: { status, db, cloudinary }.

## Task
- /api/health returns { status, db, cloudinary } only (unauthenticated).
- A cockpit view (or the maintenance cron response) carries lastBackupAt +
  items.byState for the family — pick the lighter one.
- Tests updated; no migration; no UI change.

## Acceptance
- [x] Public payload is exactly { status, db, cloudinary }.
- [x] lastBackupAt + byState reachable for a signed-in family login (same endpoint, auth-conditional — the lighter option).
- [x] Full gate green (301/301); the UptimeRobot-facing contract unchanged (status + db present in both payloads).
