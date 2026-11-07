import { expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);

import { headerStore } from "@/test/browser-transport";
import { getRequestId } from "./request-id";

test("the proxy-injected x-request-id wins", async () => {
  headerStore.set("x-request-id", "req_test_1");
  headerStore.set("x-vercel-id", "vcl_ignored");
  expect(await getRequestId()).toBe("req_test_1");
  headerStore.clear();
});

test("x-vercel-id is the fallback when the edge did not run", async () => {
  headerStore.set("x-vercel-id", "vcl_123");
  expect(await getRequestId()).toBe("vcl_123");
  headerStore.clear();
});

test("otherwise a fresh uuid is generated", async () => {
  headerStore.clear();
  const id = await getRequestId();
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(await getRequestId()).not.toBe(id); // new request, new id
});
