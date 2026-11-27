import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Regression guard (2026-11-28): the item page's shipping floor-filter GET
// form posted to `/items/<id>` — the pre-cockpit route shape — so choosing a
// zone or marketplace sent the family to a 404 (tutoring pack finding QW-7).
// The cockpit lives under /family, so every <form action> inside
// src/app/family must target a /family/... route. Source-level guard: the
// render seam (async server component + Prisma) has no test precedent here.
const COCKPIT_DIR = path.dirname(fileURLToPath(import.meta.url));

function cockpitForms(): string[] {
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith(".tsx")) {
        const source = readFileSync(full, "utf8");
        if (/action=\{?["'`\/]/.test(source) === false) continue;
        const match = source.match(/action=\{?["'`](?!\/family)\/[^"'`]*/g);
        if (match) hits.push(`${full}: ${match.join(", ")}`);
      }
    }
  };
  walk(COCKPIT_DIR);
  return hits;
}

describe("cockpit form actions", () => {
  it("always target /family/... routes (never a dead public path)", () => {
    expect(cockpitForms()).toEqual([]);
  });
});
