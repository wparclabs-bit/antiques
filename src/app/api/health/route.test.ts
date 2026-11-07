import { expect, test, vi } from "vitest";

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);
vi.mock("next/server", async () => (await import("@/test/browser-transport")).nextServer);

import { GET } from "./route";

// The health route is the family's first route-handler test (PR 4's export
// route was the second). Invoked directly with a Request; the database is
// the real test database.
test("GET /api/health answers the documented shape", async () => {
  const response = await GET();

  expect(response.status).toBe(200);
  expect(response.headers.get("x-request-id")).toBeTruthy();
  expect(response.headers.get("cache-control")).toContain("no-store");

  const body = (await response.json()) as Record<string, unknown>;
  expect(body.status).toBe("ok");
  expect(body.db).toBe("up");
  expect(["configured", "unset"]).toContain(body.cloudinary);
  expect(body.items).toBeTypeOf("object");
  expect(body.lastBackupAt === null || !Number.isNaN(Date.parse(String(body.lastBackupAt)))).toBe(true);
});
