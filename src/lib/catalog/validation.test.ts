import { expect, test } from "vitest";
import { validateItemForm } from "./validation";

// Pure suite, no database: FormData in, per-field errors out. Batch C pins
// the 500-character cap on the four long optional fields and the numeric
// attribute bound that keeps the shipping/floor math out of Infinity.

function itemForm(fields: Record<string, string>) {
  const fd = new FormData();
  const base: Record<string, string> = {
    name: "Jati Cabinet",
    category: "FURNITURE",
    "attr.material": "Teak",
    "attr.style": "Colonial",
    "attr.heightCm": "180",
    "attr.widthCm": "90",
    "attr.depthCm": "45",
  };
  for (const [key, value] of Object.entries({ ...base, ...fields })) {
    fd.set(key, value);
  }
  return fd;
}

test("the four long optional fields accept exactly 500 characters", () => {
  for (const field of ["nameAlt", "conditionNotes", "provenance", "provenanceAlt"]) {
    const result = validateItemForm(itemForm({ [field]: "a".repeat(500) }));
    expect(result.ok).toBe(true);
  }
});

test("the four long optional fields reject 501 characters, naming the field", () => {
  const messages: Record<string, string> = {
    nameAlt: "Keep the English name under 500 characters.",
    conditionNotes: "Keep the condition notes under 500 characters.",
    provenance: "Keep the story under 500 characters.",
    provenanceAlt: "Keep the English story under 500 characters.",
  };
  for (const [field, message] of Object.entries(messages)) {
    const result = validateItemForm(itemForm({ [field]: "a".repeat(501) }));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error(`${field} accepted 501 characters`);
    expect(result.fieldErrors[field]).toBe(message);
  }
});

test("attribute numbers up to 1,000,000 pass; beyond it is refused", () => {
  const atLimit = validateItemForm(itemForm({ "attr.weightKg": "1000000" }));
  expect(atLimit.ok).toBe(true);

  const beyond = validateItemForm(itemForm({ "attr.weightKg": "1000001" }));
  expect(beyond.ok).toBe(false);
  if (beyond.ok) throw new Error("1,000,001 was accepted");
  expect(beyond.fieldErrors.weightKg).toBe("Enter a smaller, realistic number.");
});

test("the numeric bound also rejects the Infinity paths", () => {
  for (const raw of ["1e400", "999999999999999999999"]) {
    const result = validateItemForm(itemForm({ "attr.weightKg": raw }));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error(`${raw} was accepted`);
    expect(result.fieldErrors.weightKg).toBe("Enter a smaller, realistic number.");
  }
});
