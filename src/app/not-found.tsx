import Link from "next/link";

// Fully static: the session-reading nav lives in the /family layout (ADR-0004),
// which does not wrap this page.
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Not found</h1>
      <p className="text-sm text-muted-foreground">
        That page doesn&rsquo;t exist — the record may have been removed.
      </p>
      <Link
        href="/family"
        className="text-sm text-primary underline-offset-2 hover:underline"
      >
        ← Back to the Catalog
      </Link>
    </main>
  );
}
