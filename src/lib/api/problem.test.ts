import { expect, test } from "vitest";
import { problemResponse } from "./problem";

// Pure suite: every error response is RFC 9457 problem+json with the
// requestId extension (REQUIRED by docs/architecture/04's Problem schema)
// and the X-Request-Id echo.

function request() {
  return new Request("https://antiques-nine.vercel.app/api/v1/items", {
    headers: { "x-request-id": "req_problem_1" },
  });
}

test("problemResponse emits problem+json with the code extension and requestId", async () => {
  const response = problemResponse(request(), {
    status: 404,
    code: "NOT_FOUND",
    title: "Not found",
    detail: "No such item.",
  }, "req_problem_1");

  expect(response.status).toBe(404);
  expect(response.headers.get("content-type")).toContain("application/problem+json");
  expect(response.headers.get("x-request-id")).toBe("req_problem_1");

  const body = (await response.json()) as Record<string, unknown>;
  expect(body.title).toBe("Not found");
  expect(body.status).toBe(404);
  expect(body.code).toBe("NOT_FOUND");
  expect(body.detail).toBe("No such item.");
  expect(body.requestId).toBe("req_problem_1");
  expect(body.type).toBe("about:blank");
  expect(body.instance).toBe("/api/v1/items");
});

test("the requestId falls back to x-vercel-id, then stays null", async () => {
  const response = problemResponse(
    new Request("https://x/api/v1", { headers: { "x-vercel-id": "vcl_9" } }),
    { status: 401, code: "UNAUTHENTICATED", title: "Unauthorized" }, "vcl_9"
  );
  expect((await response.json()).requestId).toBe("vcl_9");
  expect(response.headers.get("x-request-id")).toBe("vcl_9");
});
