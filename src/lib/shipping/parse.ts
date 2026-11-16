// The shipping/settings form parsers (Phase 4, PR 4.4): moved here from
// shipping/actions.ts so both adapters — the FormData actions and the
// shipping write-service — share one set of rules and message strings.
// Plain module: a "use server" file may only export async functions.

export const IDR_PATTERN = /^\d{1,10}$/;
export const PERCENT_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;
export const MAX_NOTE_LENGTH = 200;
export const MAX_MARKETPLACE_NAME_LENGTH = 60;
export const MAX_MARGIN_PERCENT = 1000;
export const FX_RATE_PATTERN = /^\d{1,9}(\.\d{1,2})?$/;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseIdr(raw: string, what: string): Parsed<number> {
  if (!IDR_PATTERN.test(raw)) {
    return { ok: false, error: `Enter ${what} as a whole number of rupiah.` };
  }
  return { ok: true, value: Number(raw) };
}

export function parseOptionalIdr(raw: string, what: string, min: number): Parsed<number | null> {
  if (raw === "") return { ok: true, value: null };
  const parsed = parseIdr(raw, what);
  if (!parsed.ok) return parsed;
  if (parsed.value < min) {
    return { ok: false, error: `${what} must be at least ${min}.` };
  }
  return parsed;
}

export function parsePercent(raw: string, what: string, max: number): Parsed<number> {
  if (!PERCENT_PATTERN.test(raw)) {
    return { ok: false, error: `Enter ${what} as a percentage, up to 2 decimals.` };
  }
  const value = Number(raw);
  if (value > max) {
    return { ok: false, error: `${what} cannot exceed ${max}%.` };
  }
  return { ok: true, value };
}

export function parseChannelName(raw: string, what: string): Parsed<string> {
  const name = raw.trim();
  if (!name || name.length > MAX_MARKETPLACE_NAME_LENGTH) {
    return {
      ok: false,
      error: `Enter ${what} (up to ${MAX_MARKETPLACE_NAME_LENGTH} characters).`,
    };
  }
  return { ok: true, value: name };
}

export function parseBasis(raw: string): Parsed<"PER_KG" | "PER_CUBIC_METER"> {
  if (raw !== "PER_KG" && raw !== "PER_CUBIC_METER") {
    return {
      ok: false,
      error: "Choose how this forwarder charges: per kilogram or per cubic meter.",
    };
  }
  return { ok: true, value: raw };
}
