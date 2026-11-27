import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Regression guard (2026-11-28): the /category/<slug> cards rendered with no
// background at all — text bled through text on the live site. Root cause:
// `light-dark(...)` inside Tailwind arbitrary-value classes is lowered by the
// CSS build (Lightning CSS) into an invalid two-value declaration, e.g.
//   background: var(--lightningcss-light,#fff) var(--lightningcss-dark,#18181b)
// Browsers drop that whole declaration (a shorthand cannot take two colors),
// so the card ended up transparent. The theme tokens (--card,
// --card-foreground) do the same job safely and follow the site's .dark mode.
// The built-CSS seam is not unit-testable in this node-only vitest setup, so
// this test pins the pattern out of the component source instead.
describe("ScrollStack card styling", () => {
  it("never uses light-dark() — the CSS build mangles it into invalid declarations", () => {
    const source = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "ScrollStack.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/light-dark\(/);
  });
});
