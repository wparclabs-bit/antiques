import { AppNav } from "@/components/app-nav";

// The cockpit shell (ADR-0004): everything under /family is the family's
// login-gated app, so the shared nav lives here — not in the root layout,
// which the public Showcase pages (ticket 04) must not inherit.
export default function FamilyLayout({ children }: LayoutProps<"/family">) {
  return (
    <>
      <AppNav />
      {/* The phone's fixed bottom bar needs clearance at the page bottom. */}
      <div className="pb-16 sm:pb-0">{children}</div>
    </>
  );
}
