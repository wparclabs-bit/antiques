import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);

import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import {
  createMarketplace,
  updateMarketplaceChannel,
  upsertForwarderRate,
} from "@/lib/shipping/write-service";
import type { Principal } from "@/lib/catalog/service";

// Phase 4 (PR 4.4): the channels-and-rates maintenance use-cases. The
// cockpit's rules are inherited exactly: the fee stays under 100 (the
// Price Floor divides by it), a marketplace's region is set once and never
// updated, names are unique, and the forwarder-rate PUT upserts by the
// {forwarder, zone} natural key. Neither domain audited in the cockpit,
// so tokens audit and users do not.

const OWNER = { id: "u1", email: "o@t.local", name: "Owner" } as SessionUser;
const USER: Principal = { kind: "user", user: OWNER };
const WRITER: Principal = {
  kind: "token",
  row: { id: "tok-write", name: "settings-script", scopes: ["settings:write"] },
};

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Marketplace", "Listing", "Sale", "ForwarderRate", "AuditEvent", "PricingSetting", "User" CASCADE`
  );
});

test("a token without settings:write is refused everywhere", async () => {
  const reader: Principal = { kind: "token", row: { id: "t", name: "r", scopes: ["catalog:read"] } };
  await expect(createMarketplace(reader, { name: "X", region: "DOMESTIC", feePercent: "" })).rejects.toThrow(ForbiddenError);
  await expect(updateMarketplaceChannel(reader, "id", { feePercent: "1" })).rejects.toThrow(ForbiddenError);
  await expect(upsertForwarderRate(reader, { forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "10000", insurancePercent: "0" })).rejects.toThrow(ForbiddenError);
});

test("createMarketplace: the fee defaults to 0 like the form's empty field; the region decides the currency rule", async () => {
  const marketplace = await createMarketplace(WRITER, { name: "Shopee", region: "DOMESTIC", feePercent: "" });
  expect(marketplace?.feePercent).toBe(0);
  expect(marketplace?.region).toBe("DOMESTIC");

  const audit = await prisma.auditEvent.findFirst({ where: { actorType: "TOKEN" } });
  expect(audit?.action).toBe("marketplace.create");
});

test("createMarketplace: the cockpit's refusals — duplicate name, bad region, fee ≥100", async () => {
  await createMarketplace(WRITER, { name: "Shopee", region: "DOMESTIC", feePercent: "5" });
  await expect(
    createMarketplace(WRITER, { name: "Shopee", region: "DOMESTIC", feePercent: "5" })
  ).rejects.toThrow(/A marketplace named "Shopee" already exists/);
  await expect(
    createMarketplace(WRITER, { name: "Tokopedia", region: "OFFWORLD", feePercent: "5" })
  ).rejects.toThrow(/domestic or international/);
  await expect(
    createMarketplace(WRITER, { name: "Tokopedia", region: "DOMESTIC", feePercent: "100" })
  ).rejects.toThrow(/cannot exceed 99%/);
});

test("updateMarketplaceChannel: the fee edits, the name can change, the region is immutable by omission", async () => {
  const marketplace = await createMarketplace(WRITER, { name: "Shopee", region: "DOMESTIC", feePercent: "5" });

  const edited = await updateMarketplaceChannel(WRITER, marketplace!.id, { feePercent: "12.5" });
  expect(edited?.feePercent).toBe(12.5);
  expect(edited?.name).toBe("Shopee");

  const renamed = await updateMarketplaceChannel(WRITER, marketplace!.id, { name: "Shopee ID" });
  expect(renamed?.name).toBe("Shopee ID");

  await expect(
    updateMarketplaceChannel(WRITER, marketplace!.id, { feePercent: "100" })
  ).rejects.toThrow(/cannot exceed 99%/);
  expect(await updateMarketplaceChannel(WRITER, "no-such-id", { feePercent: "1" })).toBeNull();
});

test("upsertForwarderRate: a new {forwarder, zone} creates the row; a second PUT edits it — idempotent by natural key", async () => {
  const first = await upsertForwarderRate(WRITER, {
    forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "10000", insurancePercent: "1",
  });
  expect(first?.rateIdr).toBe(10000);

  const second = await upsertForwarderRate(WRITER, {
    forwarder: "JNE", zone: "Java", basis: "PER_CUBIC_METER", rateIdr: "90000", insurancePercent: "2.5",
    volumetricDivisor: "5000", transitNote: "3-5 days",
  });
  expect(second?.id).toBe(first?.id);
  expect(second?.basis).toBe("PER_CUBIC_METER");
  expect(second?.rateIdr).toBe(90000);
  expect(second?.volumetricDivisor).toBe(5000);
  expect(second?.transitNote).toBe("3-5 days");
  expect(await prisma.forwarderRate.count()).toBe(1);
});

test("upsertForwarderRate: the cockpit's field rules — bad basis, bad numbers, long note", async () => {
  await expect(
    upsertForwarderRate(WRITER, { forwarder: "JNE", zone: "Java", basis: "PER_SMILE", rateIdr: "10000", insurancePercent: "0" })
  ).rejects.toThrow(/per kilogram or per cubic meter/);
  await expect(
    upsertForwarderRate(WRITER, { forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "10.5", insurancePercent: "0" })
  ).rejects.toThrow(/whole number of rupiah/);
  await expect(
    upsertForwarderRate(WRITER, { forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "10000", insurancePercent: "150" })
  ).rejects.toThrow(/cannot exceed 100%/);
  await expect(
    upsertForwarderRate(WRITER, { forwarder: "JNE", zone: "Java", basis: "PER_KG", rateIdr: "10000", insurancePercent: "0", transitNote: "x".repeat(201) })
  ).rejects.toThrow(/under 200 characters/);
});

test("the cockpit's user path writes no audit row; a missing marketplace is null", async () => {
  await createMarketplace(USER, { name: "Tokopedia", region: "DOMESTIC", feePercent: "1" });
  expect(await prisma.auditEvent.count()).toBe(0);
  expect(await updateMarketplaceChannel(WRITER, "no-such-id", { name: "X" })).toBeNull();
});
