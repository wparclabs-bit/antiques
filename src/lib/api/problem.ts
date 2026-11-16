// RFC 9457 problem+json responses (file 03 §8): every API error carries a
// machine-readable `code` extension and the request's correlation id —
// REQUIRED by docs/architecture/04's Problem schema, so contract tests
// enforce its presence on every error.

export type ProblemInput = {
  status: number;
  code:
    | "UNAUTHENTICATED"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "VALIDATION_FAILED"
    | "CONFLICT_STATE"
    | "GATE_EXPORT_BLOCKED"
    | "PHOTO_LIMIT"
    | "PAYLOAD_TOO_LARGE"
    | "RATE_LIMITED"
    | "IDEMPOTENCY_REPLAY_CONFLICT"
    | "INTERNAL";
  title: string;
  detail?: string;
  instance?: string;
};

// The instance defaults to the request's path; the requestId prefers the
// proxy-injected x-request-id, then x-vercel-id. extraHeaders carries the
// per-response headers some codes require (RateLimit-* + Retry-After on a
// 429, file 03 §9) without every caller re-wrapping the Response.
export function problemResponse(
  request: Request,
  input: ProblemInput,
  requestId: string | null = request.headers.get("x-request-id") ??
    request.headers.get("x-vercel-id") ??
    null,
  extraHeaders: Record<string, string> = {}
): Response {
  const url = new URL(request.url);

  return Response.json(
    {
      type: "about:blank",
      title: input.title,
      status: input.status,
      code: input.code,
      ...(input.detail ? { detail: input.detail } : {}),
      instance: input.instance ?? url.pathname,
      requestId,
    },
    {
      status: input.status,
      headers: {
        "content-type": "application/problem+json",
        "cache-control": "no-store",
        ...(requestId ? { "x-request-id": requestId } : {}),
        ...extraHeaders,
      },
    }
  );
}
