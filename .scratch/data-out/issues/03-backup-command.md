# 03: Backup command — the family's data at home

**What to build:** The Owner runs one command on their PC (`npm run backup`,
with the production database URL pasted into the environment for that run)
and gets a folder `backups/<yyyy-mm-dd>-NN/` (amended 2026-11-04: same-day
runs sequence themselves `-01`, `-02`, …) holding: the full production
database as one standard SQL file, every Cloudinary photo grouped in a
readable folder per piece (files named after the piece — amended from
`photo-1`/`photo-2`: `<piece>-1.jpg`, `<piece>-2.jpg`, … in the piece's
photo order), each piece's SKBCB certificate scan inside its own folder,
the showcase hero under its own folder, and an `index.txt` mapping every
folder to its item name. Old backups are never overwritten; the folder is
excluded from git; missing prerequisites produce a clear error instead of a
crash. The live site is untouched — this is a copy.

**Blocked by:** None (can start immediately).

**Status:** done

- [x] The pure plan builder turns production rows into the full backup plan:
      per-item folders, position-ordered photo names, certificate scans in
      their item's folder, the hero in its own, index/manifest lines, dated
      folder name
- [x] The command shell executes the plan: database dumped to standard SQL
      via the project's Docker Postgres image (no local Postgres install
      needed), photos pulled from Cloudinary originals, files written under
      `backups/<yyyy-mm-dd>-NN/`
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

**2026-11-04 (agent):** First PRODUCTION run executed (Owner chose to paste
the Neon URL in chat; agent ran it). First attempt failed — **Neon prod is
Postgres 18.6, the dockerized pg_dump was 17** ("server version mismatch");
image bumped to `postgres:18-alpine` (commit `71f5c00`). Result:
`backups/2026-11-04/` = real database.sql (96K) + **113 photo files** across
41 slug-named folders + `_showcase/hero.webp` + index.txt. No certificate
scans yet (none uploaded — expected). `backups/` confirmed invisible to git.

**2026-11-04 (agent):** Owner add-on "I need the text too, dimension etc":
every piece folder now also carries **piece.txt** — the readable record:
name + English name, category/state, STORY (Indonesian) + STORY (ENGLISH),
CONDITION, and DETAILS with the category template's labels and units
(dimensions etc.). Descriptive fields only — cost basis and sales stay in
database.sql, keeping piece.txt shareable (Owner informed; one-line change
if they want costs included). Production re-run: all 41 piece.txt files
written (spot-checked kursi-rotan-anyam-jati-tua). 2 new plan tests —
186/186, tsc clean.

**2026-11-04 (Owner feedback, same day):** "Name inside folder should be
same as folder, both the image and text files" — file naming reworked:
every file inside a piece's folder now carries the piece's name
(`<piece>-1.jpg`, `<piece>-2.jpg`, …, `<piece>.txt`,
`<piece>-certificate.pdf`; the hero follows in its `_showcase` folder as
`_showcase.webp`). Production backup re-run fresh (old-format files from
the earlier same-day run cleared first): 113 photos + 41 text records in
the new naming. 9 plan tests green; docs updated everywhere the old
`piece.txt` name appeared.

**2026-11-04 (Owner feedback, same day):** "Folder name YYYY-MM-DD-01 or 02
or 03" — same-day runs now each get their own numbered folder: the shell
counts existing `backups/<date>-NN` folders and the run lands in the next
number (`-01` first, `-02` second, …), so reruns never mix. Production
re-run fresh: `backups/2026-11-04-01/`. 9 plan tests cover the sequence.

**2026-11-04 (Owner):** Backup verified on the real folder — "Done".
