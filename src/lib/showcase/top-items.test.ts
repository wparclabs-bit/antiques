import { beforeEach, expect, test, vi } from "vitest";

// ---------------------------------------------------------------------------
// The "Top 5" picker's seam tests (ticket 08). Same shape as the other
// showcase suites: transport mocked, database real.
// ---------------------------------------------------------------------------

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/navigation", async () => (await import("@/test/browser-transport")).nextNavigation);
vi.mock("next/cache", async () => (await import("@/test/browser-transport")).nextCache);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signIn } from "@/lib/auth/actions";
import { updateTopItems } from "./actions";
import { listTopShowcaseItems } from "./public-items";
import { cookieStore } from "@/test/browser-transport";

function form(ranks: Record<number, string>) {
  const fd = new FormData();
  for (let rank = 1; rank <= 6; rank++) fd.set(`top${rank}`, ranks[rank] ?? "");
  return fd;
}

async function signInAs(email: string, password: string) {
  await expect(
    signIn({ error: null }, (() => {
      const fd = new FormData();
      fd.set("email", email);
      fd.set("password", password);
      return fd;
    })())
  ).rejects.toThrow(/NEXT_REDIRECT/);
}

async function createOwner() {
  await prisma.user.create({
    data: {
      email: "owner@test.local",
      name: "Test Owner",
      passwordHash: await hashPassword("owner-password-1"),
    },
  });
}

async function seedItem(
  name: string,
  state: "DRAFT" | "CATALOGED" | "SOLD" = "CATALOGED"
) {
  return prisma.item.create({
    data: { name, category: "FURNITURE", state, attributes: {} },
  });
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "User", "Session", "Item" CASCADE`);
  cookieStore.clear();
});

test("the Owner ranks up to six items and the strip reads in order", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");
  const items = [];
  for (const name of ["Satu", "Dua", "Tiga", "Empat", "Lima", "Enam"]) {
    items.push(await seedItem(name));
  }

  const result = await updateTopItems(
    { error: null },
    form({
      1: items[1]!.id,
      2: items[0]!.id,
      3: items[2]!.id,
      4: items[3]!.id,
      5: items[4]!.id,
      6: items[5]!.id,
    })
  );
  expect(result.error).toBeNull();

  const top = await listTopShowcaseItems();
  expect(top.map((item) => item.name)).toEqual([
    "Dua",
    "Satu",
    "Tiga",
    "Empat",
    "Lima",
    "Enam",
  ]);
});

test("re-saving drops the ranks that were removed", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");
  const a = await seedItem("Kursi Betawi");
  const b = await seedItem("Lemari Besar");

  await updateTopItems({ error: null }, form({ 1: a.id, 2: b.id }));
  await updateTopItems({ error: null }, form({ 1: b.id }));

  const top = await listTopShowcaseItems();
  expect(top.map((item) => item.name)).toEqual(["Lemari Besar"]);
  expect((await prisma.item.findUniqueOrThrow({ where: { id: a.id } })).topRank).toBeNull();
});

test("the same piece in two positions is refused", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");
  const a = await seedItem("Kursi Betawi");

  const result = await updateTopItems({ error: null }, form({ 1: a.id, 2: a.id }));
  expect(result.error).toMatch(/twice/);
  expect(await listTopShowcaseItems()).toHaveLength(0);
});

test("draft and unknown items are refused", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");
  const draft = await seedItem("Draft piece", "DRAFT");

  const draftResult = await updateTopItems({ error: null }, form({ 1: draft.id }));
  expect(draftResult.error).toMatch(/not visible on the Showcase/);

  const unknownResult = await updateTopItems({ error: null }, form({ 1: "no-such-id" }));
  expect(unknownResult.error).toMatch(/not visible on the Showcase/);

  expect(await listTopShowcaseItems()).toHaveLength(0);
});

test("a piece that later sells drops off the public strip by itself", async () => {
  await createOwner();
  await signInAs("owner@test.local", "owner-password-1");
  const a = await seedItem("Kursi Betawi");
  await updateTopItems({ error: null }, form({ 1: a.id }));
  expect(await listTopShowcaseItems()).toHaveLength(1);

  await prisma.item.update({ where: { id: a.id }, data: { state: "SOLD" } });
  expect(await listTopShowcaseItems()).toHaveLength(0);
});
