import Link from "next/link";
import { LayoutGrid, Plus, ReceiptText, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { signOut } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";
import { Button } from "@/components/ui/button";

// The app's shared navigation (ticket 10): a top bar on desktop, a fixed
// bottom bar on phones — Catalog · Add · Sale log · More, four thumb-sized
// destinations per the platform guidance. Rendered only for a signed-in
// family login; the login page stands alone. Server-rendered: no active
// highlighting, just the links (each page marks where you are with its
// own heading and back links).

const DESTINATIONS = [
  { href: "/family/sales", label: "Sale log" },
  { href: "/family/export", label: "Export" },
  { href: "/family/clearance", label: "Clearance" },
  { href: "/family/research", label: "Research" },
  { href: "/family/settings", label: "Settings" },
];

export async function AppNav() {
  const user = await getSessionUser();
  if (!user) return null;

  return (
    <>
      {/* Desktop top bar. */}
      <header className="hidden border-b border-border bg-background sm:block">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-6 py-3">
          <Link href="/family" className="font-heading text-lg font-semibold tracking-tight">
            Antiques · family archive
          </Link>
          <nav className="flex items-center gap-1">
            {DESTINATIONS.map((destination) => (
              <Button
                key={destination.href}
                variant="ghost"
                size="sm"
                render={<Link href={destination.href} />}
              >
                {destination.label}
              </Button>
            ))}
            <Button size="sm" render={<Link href="/family/items/new" />}>
              Record an Item
            </Button>
            <form action={signOut}>
              <Button type="submit" variant="ghost" size="sm">
                Sign out
              </Button>
            </form>
          </nav>
        </div>
      </header>

      {/* Phone bottom bar — fixed, thumb-reachable. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        {BOTTOM_DESTINATIONS.map((destination) => (
          <BottomLink key={destination.href} {...destination} />
        ))}
      </nav>
    </>
  );
}

const BOTTOM_DESTINATIONS = [
  { href: "/family", label: "Catalog", Icon: LayoutGrid },
  { href: "/family/items/new", label: "Add", Icon: Plus },
  { href: "/family/sales", label: "Sale log", Icon: ReceiptText },
  { href: "/family/settings", label: "More", Icon: Settings },
] as const;

function BottomLink({
  href,
  label,
  Icon,
}: {
  href: string;
  label: string;
  Icon: LucideIcon;
}) {
  const primary = href === "/family/items/new";
  return (
    <Link
      href={href}
      className={
        primary
          ? "flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium"
          : "flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-xs text-muted-foreground"
      }
    >
      {primary ? (
        <span
          aria-hidden
          className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground"
        >
          <Icon className="size-4" />
        </span>
      ) : (
        <Icon aria-hidden className="size-5" />
      )}
      {label}
    </Link>
  );
}
