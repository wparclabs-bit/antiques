// Typed catalog errors (batch E): the catches must be precise — a string
// comparison would swallow unrelated failures. Not a "use server" module:
// Server Action files may only export async functions.
export class PhotoCapError extends Error {
  constructor() {
    super("An item can have up to 10 photos.");
    this.name = "PhotoCapError";
  }
}

export class CatalogStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogStateError";
  }
}
