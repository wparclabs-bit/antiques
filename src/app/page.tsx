import Link from "next/link";

// Interim landing (ticket 01 of the Showcase): ADR-0004 makes "/" the public
// Showcase, but its pages are tickets 04–05. Until then this quiet holding
// page stands in the doorway — no session read, fully static.
export const metadata = {
  title: "Our Indonesian Antiques",
};

export default function ShowcasePlaceholder() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="font-heading text-4xl font-semibold tracking-tight">
        Our Indonesian Antiques
      </h1>
      <p className="max-w-md text-muted-foreground">
        The family&rsquo;s collection is being prepared for its public debut —
        pieces that tell a story are on their way.
      </p>
      <Link
        href="/family/login"
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        Family login
      </Link>
    </main>
  );
}
