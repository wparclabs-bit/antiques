// Typed catalog errors (batch E): the catches must be precise — a string
// comparison would swallow unrelated failures. Not a "use server" module:
// Server Action files may only export async functions.
export class PhotoCapError extends Error {
  constructor(message = "An item can have up to 10 photos.") {
    super(message);
    this.name = "PhotoCapError";
  }
}

export class CatalogStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogStateError";
  }
}

// Phase 4 (PR 4.2): an If-Match precondition named a row state the caller
// did not see — the edit must be replayed against a fresh read.
export class StaleMatchError extends Error {
  constructor() {
    super("The piece changed since you read it — GET it again and re-apply your edit.");
    this.name = "StaleMatchError";
  }
}

// Phase 4 (PR 4.2): a well-formed request whose FIELD values the domain
// refuses (upload problems, a reorder list that isn't the item's photos).
// Distinct from CatalogStateError so routes can answer 422 vs 409.
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
