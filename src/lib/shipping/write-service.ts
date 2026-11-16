import { ForbiddenError } from "@/lib/auth/errors";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { auditWrite } from "@/lib/api/audit";
import { CatalogStateError, ValidationError } from "@/lib/catalog/errors";
import { CURRENCY_CODE_PATTERN } from "@/lib/catalog/display";
import { SINGLETON_SETTING_ID } from "@/lib/shipping/seed";
import {
  FX_RATE_PATTERN,
  MAX_MARGIN_PERCENT,
  MAX_NOTE_LENGTH,
  parseBasis,
  parseChannelName,
  parseIdr,
  parseOptionalIdr,
  parsePercent,
} from "@/lib/shipping/parse";
import type { ListingStatus, MarketplaceRegion } from "@/generated/prisma/enums";
import type { Principal } from "@/lib/catalog/service";

// The channels-and-rates maintenance use-cases (Phase 4, PR 4.4 — the
// parked tail, unlocked 2026-11-17). Rules inherited from the cockpit
// actions via the shared parsers: the fee stays under 100 (the Price
// Floor divides by it), a marketplace's region is set once and never
// updated, names are unique, and the forwarder-rate PUT upserts by the
// {forwarder, zone} natural key. Neither domain audited in the cockpit,
// so tokens audit and users do not.

export type AuditContext = { requestId?: string | null; ip?: string | null };

function assertSettingsWrite(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("settings:write")) {
    throw new ForbiddenError("This token lacks the settings:write scope.");
  }
}

export type MarketplaceWire = {
  id: string;
  name: string;
  region: MarketplaceRegion;
  feePercent: number;
};

async function auditIfToken(
  principal: Principal,
  db: Prisma.TransactionClient,
  action: string,
  resource: string,
  before: unknown,
  after: unknown,
  ctx?: AuditContext
): Promise<void> {
  if (principal.kind !== "token") return;
  await auditWrite(db, {
    actorId: principal.row.id,
    action,
    resource,
    before,
    after,
    requestId: ctx?.requestId ?? null,
    ip: ctx?.ip ?? null,
  });
}

function toMarketplaceWire(row: {
  id: string;
  name: string;
  region: MarketplaceRegion;
  feePercent: Prisma.Decimal;
}): MarketplaceWire {
  return { ...row, feePercent: Number(row.feePercent) };
}

// The fee is optional on the wire like the form's empty field: absent or
// "" means "no fee yet" — the Price Floor treats it as 0.
function parseFee(raw: unknown): { value: number } | { error: string } {
  const feeRaw = typeof raw === "string" ? raw.trim() : "";
  if (feeRaw === "") return { value: 0 };
  const parsed = parsePercent(feeRaw, "the marketplace fee", 99);
  if (!parsed.ok) return parsed;
  return { value: parsed.value };
}

export async function createMarketplace(
  principal: Principal,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<MarketplaceWire | null> {
  assertSettingsWrite(principal);

  const name = parseChannelName(
    typeof input.name === "string" ? input.name : "",
    "the marketplace name"
  );
  if (!name.ok) throw new ValidationError(name.error);

  const region = typeof input.region === "string" ? input.region : "";
  if (region !== "DOMESTIC" && region !== "INTERNATIONAL") {
    throw new ValidationError("Choose whether this marketplace is domestic or international.");
  }

  const fee = parseFee(input.feePercent ?? "");
  if ("error" in fee) throw new ValidationError(fee.error);

  const existing = await prisma.marketplace.findUnique({ where: { name: name.value } });
  if (existing) {
    throw new CatalogStateError(`A marketplace named "${name.value}" already exists.`);
  }

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.marketplace.create({
      data: { name: name.value, region, feePercent: fee.value },
    });
    await auditIfToken(principal, tx, "marketplace.create", `Marketplace:${row.id}`, undefined, {
      name: name.value,
      region,
      feePercent: fee.value,
    }, ctx);
    return row;
  });

  revalidatePath("/family/settings");
  return toMarketplaceWire(created);
}

export async function updateMarketplaceChannel(
  principal: Principal,
  id: string,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<MarketplaceWire | null> {
  assertSettingsWrite(principal);

  const existing = await prisma.marketplace.findUnique({ where: { id } });
  if (!existing) return null;

  const data: { name?: string; feePercent?: number } = {};

  if (input.name !== undefined) {
    const name = parseChannelName(
      typeof input.name === "string" ? input.name : "",
      "the marketplace name"
    );
    if (!name.ok) throw new ValidationError(name.error);
    if (name.value !== existing.name) {
      const taken = await prisma.marketplace.findUnique({ where: { name: name.value } });
      if (taken) {
        throw new CatalogStateError(`A marketplace named "${name.value}" already exists.`);
      }
    }
    data.name = name.value;
  }

  if (input.feePercent !== undefined) {
    // The region decides the listing currency rule and is set once — the
    // fee is the row's only other editable field, capped below 100.
    const fee = parseFee(input.feePercent);
    if ("error" in fee) throw new ValidationError(fee.error);
    data.feePercent = fee.value;
  }

  if (Object.keys(data).length === 0) {
    throw new ValidationError("Send a name or a fee to change.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.marketplace.update({ where: { id }, data });
    await auditIfToken(principal, tx, "marketplace.update", `Marketplace:${id}`, {
      name: existing.name,
      feePercent: Number(existing.feePercent),
    }, { name: row.name, feePercent: Number(row.feePercent) }, ctx);
    return row;
  });

  revalidatePath("/family/settings");
  return toMarketplaceWire(updated);
}

export type ForwarderRateWire = {
  id: string;
  forwarder: string;
  zone: string;
  basis: "PER_KG" | "PER_CUBIC_METER";
  rateIdr: number;
  maxKgPerPiece: number | null;
  volumetricDivisor: number | null;
  insurancePercent: number;
  insuranceMinimumIdr: number | null;
  transitNote: string | null;
};

// The one PUT for the rates table: a {forwarder, zone} pair the family has
// never recorded creates the row (the add-forwarder/add-zone flow), one
// they have is edited (the rate-row form). Idempotent by natural key —
// the same PUT twice leaves one row with the last body's numbers.
export async function upsertForwarderRate(
  principal: Principal,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<ForwarderRateWire> {
  assertSettingsWrite(principal);

  const fieldErrors: Record<string, string> = {};
  const values: {
    forwarder: string;
    zone: string;
    basis: "PER_KG" | "PER_CUBIC_METER";
    rateIdr: number;
    insurancePercent: number;
    maxKgPerPiece: number | null;
    volumetricDivisor: number | null;
    insuranceMinimumIdr: number | null;
  } | null = null;

  const forwarder = parseChannelName(
    typeof input.forwarder === "string" ? input.forwarder : "",
    "the forwarder's name"
  );
  const zone = parseChannelName(
    typeof input.zone === "string" ? input.zone : "",
    "a destination zone"
  );
  const basis = parseBasis(typeof input.basis === "string" ? input.basis : "");
  const rateIdr = parseIdr(
    typeof input.rateIdr === "string" || typeof input.rateIdr === "number"
      ? String(input.rateIdr).trim()
      : "",
    "the rate"
  );
  const insurancePercent = parsePercent(
    input.insurancePercent === undefined || input.insurancePercent === null
      ? "0"
      : String(input.insurancePercent).trim() || "0",
    "the insurance rate",
    100
  );
  const optionalNumber = (raw: unknown, what: string, min: number) => {
    if (raw === undefined || raw === null || raw === "") return { ok: true as const, value: null };
    return parseOptionalIdr(String(raw).trim(), what, min);
  };
  const maxKgPerPiece = optionalNumber(input.maxKgPerPiece, "the piece weight limit", 1);
  const volumetricDivisor = optionalNumber(input.volumetricDivisor, "the volumetric divisor", 1);
  const insuranceMinimumIdr = optionalNumber(input.insuranceMinimumIdr, "the insurance minimum", 1);

  if (!forwarder.ok) fieldErrors.forwarder = forwarder.error;
  if (!zone.ok) fieldErrors.zone = zone.error;
  if (!basis.ok) fieldErrors.basis = basis.error;
  if (!rateIdr.ok) fieldErrors.rateIdr = rateIdr.error;
  if (!insurancePercent.ok) fieldErrors.insurancePercent = insurancePercent.error;
  if (!maxKgPerPiece.ok) fieldErrors.maxKgPerPiece = maxKgPerPiece.error;
  if (!volumetricDivisor.ok) fieldErrors.volumetricDivisor = volumetricDivisor.error;
  if (!insuranceMinimumIdr.ok) fieldErrors.insuranceMinimumIdr = insuranceMinimumIdr.error;

  const transitNote = typeof input.transitNote === "string" ? input.transitNote.trim() : "";
  if (transitNote.length > MAX_NOTE_LENGTH) {
    fieldErrors.transitNote = "The note is too long — keep it under 200 characters.";
  }

  if (Object.keys(fieldErrors).length > 0 || !forwarder.ok || !zone.ok || !basis.ok || !rateIdr.ok || !insurancePercent.ok || !maxKgPerPiece.ok || !volumetricDivisor.ok || !insuranceMinimumIdr.ok) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; ") || "The rate is incomplete.",
      fieldErrors
    );
  }

  const checked = {
    forwarder: forwarder.value,
    zone: zone.value,
    basis: basis.value,
    rateIdr: rateIdr.value,
    insurancePercent: insurancePercent.value,
    maxKgPerPiece: maxKgPerPiece.value,
    volumetricDivisor: volumetricDivisor.value,
    insuranceMinimumIdr: insuranceMinimumIdr.value,
  };
  void values;

  const existing = await prisma.forwarderRate.findUnique({
    where: { forwarder_zone: { forwarder: checked.forwarder, zone: checked.zone } },
  });

  const data = {
    basis: checked.basis,
    rateIdr: checked.rateIdr,
    insurancePercent: checked.insurancePercent,
    insuranceMinimumIdr: checked.insuranceMinimumIdr,
    maxKgPerPiece: checked.maxKgPerPiece,
    volumetricDivisor: checked.volumetricDivisor,
    transitNote: transitNote || null,
  };

  const row = await prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.forwarderRate.update({ where: { id: existing.id }, data })
      : await tx.forwarderRate.create({
          data: { forwarder: checked.forwarder, zone: checked.zone, ...data },
        });
    await auditIfToken(principal, tx, existing ? "forwarder-rate.update" : "forwarder-rate.create", `ForwarderRate:${saved.id}`, existing ? { rateIdr: existing.rateIdr, basis: existing.basis } : undefined, {
      forwarder: checked.forwarder,
      zone: checked.zone,
      ...data,
    }, ctx);
    return saved;
  });

  revalidatePath("/family/settings");
  return {
    id: row.id,
    forwarder: row.forwarder,
    zone: row.zone,
    basis: row.basis,
    rateIdr: row.rateIdr,
    maxKgPerPiece: row.maxKgPerPiece,
    volumetricDivisor: row.volumetricDivisor,
    insurancePercent: Number(row.insurancePercent),
    insuranceMinimumIdr: row.insuranceMinimumIdr,
    transitNote: row.transitNote,
  };
}

// Re-exported for the routes' ListingStatus unused-import discipline.
export type { ListingStatus };

// The pricing singleton's PUT (Phase 4, PR 4.4 — the cockpit's
// updatePricingSettings rules: the margin caps at 1000, the marketplace
// currency is any 3 letters EXCEPT IDR (prices list in market money, never
// rupiah), and the FX rate is the Owner's trusted positive number).
export async function updatePricingProfile(
  principal: Principal,
  input: Record<string, unknown>,
  ctx?: AuditContext
): Promise<{ marginPercent: number; fxMarketplaceCurrency: string; fxIdrPerUnit: string }> {
  assertSettingsWrite(principal);

  const fieldErrors: Record<string, string> = {};
  const marginRaw = typeof input.marginPercent === "string" ? input.marginPercent.trim() : "";
  const margin = parsePercent(marginRaw, "the margin", MAX_MARGIN_PERCENT);
  const marginValue = margin.ok ? margin.value : null;
  if (!margin.ok) fieldErrors.marginPercent = margin.error;

  const currency =
    typeof input.fxMarketplaceCurrency === "string"
      ? input.fxMarketplaceCurrency.trim().toUpperCase()
      : "";
  if (!CURRENCY_CODE_PATTERN.test(currency)) {
    fieldErrors.fxMarketplaceCurrency = "Enter the 3-letter currency code, e.g. USD or EUR.";
  } else if (currency === "IDR") {
    fieldErrors.fxMarketplaceCurrency =
      "The marketplace currency cannot be IDR — pick the currency prices are listed in.";
  }

  const fxRaw = typeof input.fxIdrPerUnit === "string" ? input.fxIdrPerUnit.trim() : "";
  if (!FX_RATE_PATTERN.test(fxRaw) || Number(fxRaw) <= 0) {
    fieldErrors.fxIdrPerUnit =
      "Enter the FX rate as a positive number — how many IDR one unit of the marketplace currency costs.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(
      Object.entries(fieldErrors).map(([field, message]) => `${field}: ${message}`).join("; "),
      fieldErrors
    );
  }

  const row = await prisma.$transaction(async (tx) => {
    const saved = await tx.pricingSetting.upsert({
      where: { id: SINGLETON_SETTING_ID },
      update: {
        marginPercent: marginValue!,
        fxMarketplaceCurrency: currency,
        fxIdrPerUnit: fxRaw,
      },
      create: {
        id: SINGLETON_SETTING_ID,
        marginPercent: marginValue!,
        fxMarketplaceCurrency: currency,
        fxIdrPerUnit: fxRaw,
      },
    });
    await auditIfToken(principal, tx, "pricing.update", "PricingSetting:main", undefined, {
      marginPercent: marginValue!,
      fxMarketplaceCurrency: currency,
      fxIdrPerUnit: fxRaw,
    }, ctx);
    return saved;
  });

  revalidatePath("/family/settings");
  return {
    marginPercent: Number(row.marginPercent),
    fxMarketplaceCurrency: row.fxMarketplaceCurrency,
    fxIdrPerUnit: String(row.fxIdrPerUnit),
  };
}
