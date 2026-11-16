import type { ItemCategory } from "@/generated/prisma/enums";
import { CATEGORY_TEMPLATES, templateFor, type CategoryField } from "./categories";

// Validates what the item form sends, against the selected category's
// template. The same rules run no matter who calls the action — the server,
// not the browser, is the source of truth.

export type ItemFormValues = {
  name: string;
  nameAlt: string | null;
  category: ItemCategory;
  fiftyYearsOld: boolean;
  conditionNotes: string | null;
  provenance: string | null;
  provenanceAlt: string | null;
  attributes: Record<string, string | number>;
};

export type ValidatedItemForm =
  | { ok: true; values: ItemFormValues }
  | { ok: false; fieldErrors: Record<string, string> };

const MAX_TEXT_LENGTH = 500;

// One template field's form value → typed value or field error. Required-ness
// is NOT checked here (Drafts save incomplete — see the loop below); this is
// only the well-formedness rule for a value that is present.
function parseAttribute(
  field: CategoryField,
  raw: string
): { value: string | number } | { error: string } {
  if (field.type === "number") {
    const value = Number(raw);
    // Batch C: the bound is checked first, so Infinity takes the
    // realistic-number message too — 1e400 used to reach the floor math.
    if (value > 1_000_000) {
      return { error: `Enter a smaller, realistic number.` };
    }
    if (!Number.isFinite(value) || value <= 0) {
      return { error: `Enter a number greater than zero.` };
    }
    return { value };
  }
  if (field.type === "select") {
    if (field.options && !field.options.includes(raw)) {
      return { error: `Choose a value from the list.` };
    }
    return { value: raw };
  }
  if (raw.length > MAX_TEXT_LENGTH) {
    return { error: `Keep ${field.label} under 500 characters.` };
  }
  return { value: raw };
}

export function validateItemForm(formData: FormData): ValidatedItemForm {
  // The 50+ flag defaults to yes (export rules are the safe assumption).
  // The form sends "off" via a hidden input when unchecked — and "off","on"
  // when checked — so only an explicit "off" means younger than 50 years.
  const flagValues = formData.getAll("fiftyYearsOld");
  const fiftyYearsOld =
    flagValues.length === 0 ? undefined : flagValues.includes("on");

  const attributes: Record<string, unknown> = {};
  const rawCategory = String(formData.get("category") ?? "").trim();
  if (CATEGORY_TEMPLATES.some((t) => t.id === rawCategory)) {
    for (const field of templateFor(rawCategory as ItemCategory).fields) {
      const raw = String(formData.get(`attr.${field.key}`) ?? "").trim();
      if (raw) attributes[field.key] = raw;
    }
  }

  return validateItemValuesCreate({
    name: String(formData.get("name") ?? "").trim(),
    nameAlt: String(formData.get("nameAlt") ?? "").trim(),
    category: rawCategory,
    fiftyYearsOld,
    conditionNotes: String(formData.get("conditionNotes") ?? "").trim(),
    provenance: String(formData.get("provenance") ?? "").trim(),
    provenanceAlt: String(formData.get("provenanceAlt") ?? "").trim(),
    attributes,
  });
}

// ---------------------------------------------------------------------------
// Phase 4 (PR 4.2): the JSON-facing validators. Same rules as the form, one
// source of truth (file 03 §6 — "reuse, don't duplicate"): the FormData
// adapter above extracts strings and delegates. An absent optional field is
// null; an absent `fiftyYearsOld` defaults true (export rules are the safe
// assumption — the spec decision of record, 2026-11-16).
// ---------------------------------------------------------------------------

export type ItemValuesInput = {
  name?: unknown;
  nameAlt?: unknown;
  category?: unknown;
  fiftyYearsOld?: unknown;
  conditionNotes?: unknown;
  provenance?: unknown;
  provenanceAlt?: unknown;
  attributes?: unknown;
};

// One text field's JSON value → trimmed string or field error. null/absent
// means "not given" (an empty string after trim is also not given — the
// form has always stored trimmed empties as null).
function optionalText(
  key: string,
  raw: unknown,
  capMessage: string,
  fieldErrors: Record<string, string>
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    fieldErrors[key] = "Send this field as a string.";
    return null;
  }
  const value = raw.trim();
  if (value.length > MAX_TEXT_LENGTH) {
    fieldErrors[key] = capMessage;
  }
  return value || null;
}

function attributesFromJson(
  raw: unknown,
  template: { fields: CategoryField[]; label: string },
  fieldErrors: Record<string, string>
): Record<string, string | number> {
  const attributes: Record<string, string | number> = {};
  if (raw === undefined || raw === null) return attributes;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    fieldErrors.attributes = "Send attributes as an object of template fields.";
    return attributes;
  }
  const known = new Set(template.fields.map((field) => field.key));
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!known.has(key)) {
      fieldErrors[key] = `Not a field of the ${template.label} template.`;
      continue;
    }
    const field = template.fields.find((candidate) => candidate.key === key)!;
    if (typeof value === "number") {
      const parsed = parseAttribute(field, String(value));
      if ("error" in parsed) fieldErrors[key] = parsed.error;
      else attributes[key] = parsed.value;
    } else if (typeof value === "string") {
      const parsed = parseAttribute(field, value.trim());
      if ("error" in parsed) fieldErrors[key] = parsed.error;
      else attributes[key] = parsed.value;
    } else {
      fieldErrors[key] = "Enter this field as text or a number.";
    }
  }
  return attributes;
}

export function validateItemValuesCreate(
  input: ItemValuesInput
): ValidatedItemForm {
  const fieldErrors: Record<string, string> = {};

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) fieldErrors.name = "Enter a name.";
  else if (name.length > MAX_TEXT_LENGTH)
    fieldErrors.name = "Keep the name under 500 characters.";

  const nameAlt = optionalText("nameAlt", input.nameAlt, "Keep the English name under 500 characters.", fieldErrors);
  const conditionNotes = optionalText("conditionNotes", input.conditionNotes, "Keep the condition notes under 500 characters.", fieldErrors);
  const provenance = optionalText("provenance", input.provenance, "Keep the story under 500 characters.", fieldErrors);
  const provenanceAlt = optionalText("provenanceAlt", input.provenanceAlt, "Keep the English story under 500 characters.", fieldErrors);

  const category = typeof input.category === "string" ? input.category.trim() : "";
  if (!CATEGORY_TEMPLATES.some((t) => t.id === category)) {
    fieldErrors.category = "Choose a category.";
  }

  let attributes: Record<string, string | number> = {};
  if (!fieldErrors.category) {
    // Required-ness is NOT checked here: an Item may be saved incomplete and
    // rest as a Draft (spec story 10 — cataloging happens in many sittings).
    // Required fields are enforced when the record moves Draft -> Cataloged
    // (missingForCataloged). What we do reject is bad data: values that are
    // present must be well-formed for their field type.
    attributes = attributesFromJson(
      input.attributes,
      templateFor(category as ItemCategory),
      fieldErrors
    );
  }

  let fiftyYearsOld = true;
  if (input.fiftyYearsOld !== undefined) {
    if (typeof input.fiftyYearsOld !== "boolean") {
      fieldErrors.fiftyYearsOld = "The fifty-years flag must be true or false.";
    } else {
      fiftyYearsOld = input.fiftyYearsOld;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }

  return {
    ok: true,
    values: {
      name,
      nameAlt,
      category: category as ItemCategory,
      fiftyYearsOld,
      conditionNotes,
      provenance,
      provenanceAlt,
      attributes,
    },
  };
}

// The PATCH validator: only the fields the body SENT are validated and
// returned; absent fields mean "unchanged". The template comes from the
// EFFECTIVE category (the patch's category when it sends one, else the
// stored one) — the caller resolves that, because only it has the row.
export type ValidatedItemPatch =
  | { ok: true; values: Partial<ItemFormValues> }
  | { ok: false; fieldErrors: Record<string, string> };

export function validateItemValuesPatch(
  input: ItemValuesInput,
  templateCategory: ItemCategory
): ValidatedItemPatch {
  const fieldErrors: Record<string, string> = {};
  const values: Partial<ItemFormValues> = {};

  if (input.name !== undefined) {
    if (typeof input.name !== "string") fieldErrors.name = "Send this field as a string.";
    else {
      const name = input.name.trim();
      if (!name) fieldErrors.name = "Enter a name.";
      else if (name.length > MAX_TEXT_LENGTH) fieldErrors.name = "Keep the name under 500 characters.";
      else values.name = name;
    }
  }

  const textMappings = [
    ["nameAlt", "nameAlt", "Keep the English name under 500 characters."],
    ["conditionNotes", "conditionNotes", "Keep the condition notes under 500 characters."],
    ["provenance", "provenance", "Keep the story under 500 characters."],
    ["provenanceAlt", "provenanceAlt", "Keep the English story under 500 characters."],
  ] as const;
  for (const [inputKey, valueKey, capMessage] of textMappings) {
    if (input[inputKey] !== undefined) {
      const value = optionalText(inputKey, input[inputKey], capMessage, fieldErrors);
      if (!fieldErrors[inputKey]) values[valueKey] = value;
    }
  }

  let category: ItemCategory | undefined;
  if (input.category !== undefined) {
    const raw = typeof input.category === "string" ? input.category.trim() : "";
    if (!CATEGORY_TEMPLATES.some((t) => t.id === raw)) {
      fieldErrors.category = "Choose a category.";
    } else {
      category = raw as ItemCategory;
      values.category = category;
    }
  }

  if (input.fiftyYearsOld !== undefined) {
    if (typeof input.fiftyYearsOld !== "boolean") {
      fieldErrors.fiftyYearsOld = "The fifty-years flag must be true or false.";
    } else {
      values.fiftyYearsOld = input.fiftyYearsOld;
    }
  }

  if (input.attributes !== undefined) {
    if (typeof input.attributes !== "object" || input.attributes === null || Array.isArray(input.attributes)) {
      fieldErrors.attributes = "Send attributes as an object of template fields.";
    } else {
      // Attributes are replaced wholesale when present (the edit form has
      // always prefilled every template field — nothing entered can
      // silently vanish).
      values.attributes = attributesFromJson(input.attributes, templateFor(templateCategory), fieldErrors);
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true, values };
}

// What a record still needs before it can move from Draft to Cataloged:
// every required template field and at least one photo. Returned as
// human-readable labels so the UI can show the family exactly what is left.
export function missingForCataloged(input: {
  category: ItemCategory;
  attributes: Record<string, string | number>;
  photoCount: number;
}): string[] {
  const missing: string[] = [];

  for (const field of templateFor(input.category).fields) {
    if (field.required && input.attributes[field.key] === undefined) {
      missing.push(field.label + (field.unit ? ` (${field.unit})` : ""));
    }
  }
  if (input.photoCount === 0) {
    missing.push("at least one photo");
  }

  return missing;
}
