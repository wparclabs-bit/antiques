// Shared wire-input parsers for the Phase 4 write routes (file 03 §6:
// "Dates: ISO 8601"). The family records from Indonesia (UTC+7) — the
// cockpit's 14-hour future slack is applied by the CALLERS, not here; this
// only normalizes a date or date-time string into a UTC instant.

export function parseWireDate(raw: unknown): Date | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const date = new Date(`${trimmed}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}
