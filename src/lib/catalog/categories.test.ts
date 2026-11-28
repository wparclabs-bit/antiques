import { expect, test } from "vitest";
import { CATEGORY_TEMPLATES } from "./categories";

// Phase 5.5 (Owner, 2026-11-28): the public piece page renders the Detail
// section in the visitor's language. Every template field therefore needs
// an Indonesian label (labelId) — a new field without one would silently
// fall back to English on the Indonesian page, so this pin refuses it.

test("every field in every template carries an Indonesian label", () => {
  const missing: string[] = [];
  for (const template of CATEGORY_TEMPLATES) {
    for (const field of template.fields) {
      if (!field.labelId?.trim()) missing.push(`${template.id}/${field.key}`);
    }
  }
  expect(missing).toEqual([]);
});

test("the furniture measurements speak the Owner's panjang/lebar/tinggi", () => {
  const furniture = CATEGORY_TEMPLATES.find((t) => t.id === "FURNITURE")!;
  const labelId = (key: string) =>
    furniture.fields.find((f) => f.key === key)!.labelId;
  expect(labelId("heightCm")).toBe("Tinggi");
  expect(labelId("widthCm")).toBe("Lebar");
  expect(labelId("depthCm")).toBe("Panjang");
  expect(labelId("weightKg")).toBe("Berat");
});
