import { describe, expect, test } from "vitest";

// Pure unit tests — no transport, no database.
import { firstFreeSlug, slugifyName } from "./slug";

describe("slugifyName", () => {
  test("lowercases, dashes separators, trims edges", () => {
    expect(slugifyName("Lemari Jati Antik")).toBe("lemari-jati-antik");
    expect(slugifyName("  Kursi Betawi — Bubut! ")).toBe("kursi-betawi-bubut");
  });

  test("folds accented letters", () => {
    expect(slugifyName("Kabáté")).toBe("kabate");
  });

  test("an all-symbol name yields an empty base for the caller to guard", () => {
    expect(slugifyName("!!!")).toBe("");
  });
});

describe("firstFreeSlug", () => {
  test("returns the base when free", () => {
    expect(firstFreeSlug("meja-bulet", new Set())).toBe("meja-bulet");
  });

  test("appends -2, -3 when taken", () => {
    const taken = new Set(["meja-bulet", "meja-bulet-2"]);
    expect(firstFreeSlug("meja-bulet", taken)).toBe("meja-bulet-3");
  });

  test("guards an empty base", () => {
    expect(firstFreeSlug("", new Set())).toBe("piece");
    expect(firstFreeSlug("", new Set(["piece"]))).toBe("piece-2");
  });
});
