import { ForbiddenError } from "@/lib/auth/errors";
import {
  CatalogStateError,
  GateExportBlockedError,
  PhotoCapError,
  StaleMatchError,
  ValidationError,
} from "@/lib/catalog/errors";
import { ExportDeadlineError } from "@/lib/export/api-export";
import { problemResponse } from "@/lib/api/problem";

// The write routes' one catch-shape (Phase 4, PR 4.2): the use-case layer
// throws typed errors; every route maps them to the SAME problems, so a
// gate refusal reads identically no matter which endpoint hit it. Returns
// null for unrecognized errors — the caller rethrows those (they are real
// failures, not refusals).

export function problemForThrown(
  request: Request,
  error: unknown,
  requestId: string | null
): Response | null {
  if (error instanceof ForbiddenError) {
    return problemResponse(request, {
      status: 403,
      code: "FORBIDDEN",
      title: "This token lacks the required scope.",
      detail: error.message,
    }, requestId);
  }
  if (error instanceof StaleMatchError) {
    return problemResponse(request, {
      status: 412,
      code: "CONFLICT_STATE",
      title: "The piece changed since you read it.",
      detail: error.message,
    }, requestId);
  }
  if (error instanceof GateExportBlockedError) {
    return problemResponse(request, {
      status: 409,
      code: "GATE_EXPORT_BLOCKED",
      title: "Export clearance required",
      detail: error.message,
    }, requestId);
  }
  if (error instanceof ExportDeadlineError) {
    return problemResponse(request, {
      status: 504,
      code: "INTERNAL",
      title: "The export ran out of time.",
      detail: error.message,
    }, requestId);
  }
  if (error instanceof CatalogStateError) {
    return problemResponse(request, {
      status: 409,
      code: "CONFLICT_STATE",
      title: "The request conflicts with the piece's state.",
      detail: error.message,
    }, requestId);
  }
  if (error instanceof PhotoCapError) {
    return problemResponse(request, {
      status: 422,
      code: "PHOTO_LIMIT",
      title: "Photo limit reached.",
      detail: error.message,
    }, requestId);
  }
  if (error instanceof ValidationError) {
    return problemResponse(request, {
      status: 422,
      code: "VALIDATION_FAILED",
      title: "Some fields need attention.",
      detail: error.message,
    }, requestId);
  }
  return null;
}
