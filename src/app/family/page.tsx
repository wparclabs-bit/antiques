import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { listItems } from "@/lib/catalog/actions";
import { getAttentionRows, getStateCounts } from "@/lib/attention";
import {
  AttentionPanel,
  CatalogResults,
  CatalogToolbar,
  parseCatalogParams,
} from "./home-sections";

// The page reads the session cookie, so it must render per request.
export const instant = false;

// The Ledger home (ticket 10): the catalog IS the dashboard. A thin
// "Needs attention" strip derived from the records sits on top; the stage
// chips carry the counts; the photo ledger fills the rest. The sections
// live in ./home-sections — this page is session, parse, fetch, render.
export default async function HomePage({
  searchParams,
}: PageProps<"/">) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/family/login");
  }

  const filters = parseCatalogParams(await searchParams);

  const [items, attentionRows, stateCounts] = await Promise.all([
    listItems(filters),
    getAttentionRows(),
    getStateCounts(filters.view),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          The family archive
        </h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {user.name} ({user.email})
        </p>
      </header>

      <AttentionPanel rows={attentionRows} />

      <CatalogToolbar filters={filters} stateCounts={stateCounts} />

      <CatalogResults items={items} filters={filters} />
    </main>
  );
}
