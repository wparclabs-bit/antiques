import { problemResponse } from "@/lib/api/problem";
import { getRequestId } from "@/lib/request-id";

// Strict JSON bodies (Phase 4, PR 4.1 — file 03 §6). Write endpoints
// accept ONLY what their wire contract allows: unknown fields are
// rejected with a 422 naming them, not silently ignored — a typo'd body
// must never write half an edit. Pure module: no database.

const DEFAULT_MAX_BYTES = 1_000_000;

export type BodyParseResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: Response };

export type ParseJsonBodyInput = {
  allowed: readonly string[];
  // JSON bodies are small; the 4.5 MB platform concern is multipart
  // uploads (file 03 §7), not these. 1 MB is generous for an edit.
  maxBytes?: number;
};

export async function parseJsonBody(
  request: Request,
  input: ParseJsonBodyInput
): Promise<BodyParseResult> {
  const requestId = await getRequestId();
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: tooLarge(request, requestId) };
  }

  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return { ok: false, response: tooLarge(request, requestId) };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      response: problemResponse(request, {
        status: 422,
        code: "VALIDATION_FAILED",
        title: "The body is not valid JSON.",
      }, requestId),
    };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      response: problemResponse(request, {
        status: 422,
        code: "VALIDATION_FAILED",
        title: "The body must be a JSON object.",
      }, requestId),
    };
  }

  const allowed = new Set<string>(input.allowed);
  const unknown = Object.keys(parsed).filter((key) => !allowed.has(key));
  if (unknown.length > 0) {
    return {
      ok: false,
      response: problemResponse(request, {
        status: 422,
        code: "VALIDATION_FAILED",
        title: "The body has fields outside this endpoint's contract.",
        detail: `Unexpected field${unknown.length === 1 ? "" : "s"}: ${unknown.join(", ")}.`,
      }, requestId),
    };
  }

  return { ok: true, body: parsed as Record<string, unknown> };
}

function tooLarge(request: Request, requestId: string): Response {
  return problemResponse(request, {
    status: 413,
    code: "PAYLOAD_TOO_LARGE",
    title: "The JSON body is too large.",
  }, requestId);
}
