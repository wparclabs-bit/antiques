import { describe, expect, test, vi } from "vitest";

// Phase 4 (PR 4.1): strict JSON bodies (file 03 §6). Write endpoints accept
// ONLY what their wire contract allows — unknown fields are rejected, not
// ignored, so a typo'd body never silently writes half an edit. The parser
// itself is pure; the requestId seam is the same Next transport the other
// suites mock.

vi.mock("next/headers", async () => (await import("@/test/browser-transport")).nextHeaders);

import { parseJsonBody } from "@/lib/api/body";

function jsonRequest(payload: string, extraHeaders: Record<string, string> = {}) {
  return new Request("https://x/api/v1/items", {
    method: "POST",
    body: payload,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

async function problemOf(response: Response) {
  expect(response.headers.get("content-type")).toBe("application/problem+json");
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.requestId).toBeTruthy();
  return body;
}

describe("parseJsonBody", () => {
  test("accepts an object whose keys are all allowed", async () => {
    const result = await parseJsonBody(jsonRequest(JSON.stringify({ name: "Lemari Jati", notes: null })), {
      allowed: ["name", "notes"],
    });
    expect(result).toEqual({ ok: true, body: { name: "Lemari Jati", notes: null } });
  });

  test("rejects an unknown field with a 422 naming it — no silent ignoring", async () => {
    const result = await parseJsonBody(jsonRequest(JSON.stringify({ name: "Lemari", costBasis: 1 })), {
      allowed: ["name"],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(422);
      const body = await problemOf(result.response);
      expect(body.code).toBe("VALIDATION_FAILED");
      expect(String(body.detail)).toContain("costBasis");
    }
  });

  test("rejects invalid JSON with a 422", async () => {
    const result = await parseJsonBody(jsonRequest("{not json"), { allowed: ["name"] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(422);
      const body = await problemOf(result.response);
      expect(body.code).toBe("VALIDATION_FAILED");
    }
  });

  test("rejects a non-object body (arrays, strings, numbers) with a 422", async () => {
    for (const payload of ['["a"]', '"text"', "42", "null"]) {
      const result = await parseJsonBody(jsonRequest(payload), { allowed: ["name"] });
      expect(result.ok, payload).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(422);
    }
  });

  test("rejects an oversized body with a 413 before any parsing", async () => {
    const result = await parseJsonBody(jsonRequest(JSON.stringify({ name: "x".repeat(100) })), {
      allowed: ["name"],
      maxBytes: 10,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(413);
      const body = await problemOf(result.response);
      expect(body.code).toBe("PAYLOAD_TOO_LARGE");
    }
  });

  test("nested objects under an allowed key are the route's business", async () => {
    const result = await parseJsonBody(
      jsonRequest(JSON.stringify({ attributes: { wood: "Teak", extra: true } })),
      { allowed: ["attributes"] }
    );
    expect(result).toEqual({ ok: true, body: { attributes: { wood: "Teak", extra: true } } });
  });
});
