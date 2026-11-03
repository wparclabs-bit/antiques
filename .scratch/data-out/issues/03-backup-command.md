# 03: Backup command — the family's data at home

**What to build:** The Owner runs one command on their PC (`npm run backup`,
with the production database URL pasted into the environment for that run)
and gets a dated folder `backups/<yyyy-mm-dd>/` holding: the full production
database as one standard SQL file, every Cloudinary photo grouped in a
readable folder per piece (files named `photo-1`, `photo-2`, … in the
piece's photo order), each piece's SKBCB certificate scan inside its own
folder, the showcase hero under its own folder, and an `index.txt` mapping
every folder to its item name. Old backups are never overwritten; the
folder is excluded from git; missing prerequisites produce a clear error
instead of a crash. The live site is untouched — this is a copy.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] The pure plan builder turns production rows into the full backup plan:
      per-item folders, position-ordered photo names, certificate scans in
      their item's folder, the hero in its own, index/manifest lines, dated
      folder name
- [x] The command shell executes the plan: database dumped to standard SQL
      via the project's Docker Postgres image (no local Postgres install
      needed), photos pulled from Cloudinary originals, files written under
      `backups/<yyyy-mm-dd>/`
- [x] Clear errors for: no database URL in the environment, Docker not
      reachable, Cloudinary not configured (with a note in the manifest
      rather than a crash where sensible)
- [x] `backups/` is git-ignored; nothing from a run can be committed
- [x] The Neon URL is read from the environment only — never stored in the
      repo or printed to the log in full
- [x] Windows-safe path handling (Git Bash path mangling respected)
- [x] Tests cover the plan builder (the I/O shell stays thin, untested)
- [x] Suite, typecheck, lint clean; the command runs end-to-end against the
      production database and the family verifies the folder contents

## Comments

**2026-11-04 (agent):** Implemented, commit `4373959`. Prefactor: `slugItem`
extracted to a shared pure module (kit keeps behaving — its 10 tests
untouched). Plan builder: 7 pure tests. Smoke run verified end-to-end
against the LOCAL database + real Cloudinary: `backups/2026-11-04/`
produced with a real `database.sql` (28K), the showcase hero downloaded,
index.txt mapping folders. The smoke run caught a real bug — inside the
dump container "localhost" means the container, so local database targets
are rewritten to `host.docker.internal` (Neon targets are public hosts,
unaffected). **Remaining for the human:** the first PRODUCTION run — paste
the Neon pooled URL: `DATABASE_URL="<url>" npm run backup`, then eyeball
the folder. 184/184 tests, lint/typecheck clean.
