import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { collectionNameFor } from "@/lib/showcase/settings";
import { getShowcaseView } from "@/lib/showcase/language";
import {
  listShowcaseItems,
  nameFor,
  storyFor,
  storyTeaser,
  type ShowcaseItem,
} from "@/lib/showcase/public-items";
import { AVAILABILITY, CATEGORY_LABELS, piecesCount, STRINGS } from "@/lib/showcase/i18n";
import { dimensionChip } from "@/lib/catalog/display";
import { categoryBySlug } from "../../category-meta";
import ScrollStack, { ScrollStackItem } from "@/components/ScrollStack";

// The category page (Owner, 2026-11-05): every piece as a numbered editorial
// row — number, material pill, the piece's name, its story teaser, attribute
// chips and its photograph — after kora.framer.media's services flow, set in
// the Family cockpit's warm-archive tokens (design-system/antiques/MASTER.md:
// Cormorant Garamond + Crimson Pro, slate on parchment, green accent).
// Reads only through the public wall (ADR-0004). Empty categories 404 —
// consistent with the Showcase hiding them everywhere.
export const instant = false;

export async function generateMetadata({
  params,
}: PageProps<"/category/[slug]">) {
  await connection();
  const { slug } = await params;
  const category = categoryBySlug(slug);
  if (!category) return {};
  const [view, items] = await Promise.all([getShowcaseView(), listShowcaseItems()]);
  const lang = view.lang;
  const inCategory = items.filter((item) => item.category === category);
  const lead = inCategory[0];
  return {
    title: `${CATEGORY_LABELS[lang][category]} — ${collectionNameFor(lang, view.settings)}`,
    description: lead
      ? (storyTeaser(storyFor(lang, lead)) ?? undefined)
      : undefined,
  };
}

export default async function CategoryPage({
  params,
}: PageProps<"/category/[slug]">) {
  await connection();
  const { slug } = await params;
  const category = categoryBySlug(slug);
  if (!category) notFound();

  const [view, items] = await Promise.all([getShowcaseView(), listShowcaseItems()]);
  const lang = view.lang;
  const t = STRINGS[lang];
  const inCategory = items.filter((item) => item.category === category);
  if (inCategory.length === 0) notFound();

  return (
    <div className="bg-[var(--background)] pb-24">
      <div className="mx-auto w-full max-w-[1100px] px-6 pt-24 md:pt-28">
        <Link
          href="/"
          className="text-sm text-[var(--muted-foreground)] underline-offset-2 hover:underline"
        >
          ← {t.back}
        </Link>
        <h1 className="mt-4 [font-family:var(--font-cormorant)] text-5xl font-semibold tracking-tight text-[var(--foreground)] md:text-6xl">
          {CATEGORY_LABELS[lang][category]}
        </h1>
        <p className="mt-2 [font-family:var(--font-crimson)] text-lg text-[var(--muted-foreground)]">
          {piecesCount(lang, inCategory.length)}
        </p>
      </div>

      {/* Desktop: the ScrollStack — cards pin and stack over each other.
          Phones: the same cards as a plain stack, full height so every
          description is visible (the stack effect clipped content there). */}
      <div className="mx-auto mt-10 hidden w-full max-w-[1100px] px-6 md:block">
        <ScrollStack
          useWindowScroll
          itemDistance={48}
          itemStackDistance={36}
          itemScale={0.05}
          dimAmount={0.15}
        >
          {inCategory.map((item, index) => (
            <ScrollStackItem
              key={item.id}
              itemClassName="!h-auto min-h-[440px]"
              style={{ height: "auto" }}
            >
              <CategoryRow item={item} index={index} lang={lang} viewPiece={t.viewPiece} />
            </ScrollStackItem>
          ))}
        </ScrollStack>
      </div>
      <div className="mx-auto mt-10 flex w-full max-w-[1100px] flex-col gap-6 px-6 md:hidden">
        {inCategory.map((item, index) => (
          <div
            key={item.id}
            className="rounded-3xl bg-[var(--card)] p-6 shadow-[0_4px_6px_rgba(0,0,0,0.1)]"
          >
            <CategoryRow item={item} index={index} lang={lang} viewPiece={t.viewPiece} />
          </div>
        ))}
      </div>
    </div>
  );
}

// The attribute chips: up to four real fields from the piece's own record —
// period, origin and style when present, then the recorded dimensions.
function chipsFor(item: ShowcaseItem, lang: "en" | "id"): string[] {
  const chips: string[] = [];
  for (const key of ["period", "origin", "style"]) {
    const value = item.attributes[key];
    if (value !== undefined) chips.push(String(value));
  }
  // Phase 5.5: labeled dimensions in the reader's order — ID P×L×T, EN
  // L×W×H (dimensionChip in lib/catalog/display, pinned by its suite).
  const dimension = dimensionChip(item.attributes, lang);
  if (dimension) chips.push(dimension);
  return chips.slice(0, 4);
}

function CategoryRow({
  item,
  index,
  lang,
  viewPiece,
}: {
  item: ShowcaseItem;
  index: number;
  lang: "en" | "id";
  viewPiece: string;
}) {
  const displayName = nameFor(lang, item);
  const teaser = storyTeaser(storyFor(lang, item));
  const material = item.attributes["material"];
  const chips = chipsFor(item, lang);
  const photo = item.photos[0];

  return (
    <div className="h-full">
      <Link
        href={`/piece/${item.slug ?? item.id}`}
        className="group grid h-full items-center gap-8 md:grid-cols-2"
      >
        <div className="order-2 md:order-1">
          <div className="flex items-center gap-4">
            <span
              aria-hidden
              className="[font-family:var(--font-cormorant)] text-3xl font-semibold text-[var(--brass)]"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            {material ? (
              <span className="rounded-full bg-[var(--muted)] px-3 py-1 text-sm text-[var(--secondary-foreground)]">
                {String(material)}
              </span>
            ) : null}
            <span className="flex items-center gap-1.5 rounded-full bg-[var(--muted)] px-3 py-1 text-sm text-[var(--secondary-foreground)]">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{
                  background:
                    item.state === "LISTED"
                      ? "var(--brass)"
                      : item.state === "RESERVED"
                        ? "#d97706"
                        : "#059669",
                }}
              />
              {AVAILABILITY[item.state as keyof typeof AVAILABILITY][lang]}
            </span>
          </div>
          <h2 className="mt-4 [font-family:var(--font-cormorant)] text-3xl font-semibold tracking-tight text-[var(--foreground)] md:text-4xl">
            {displayName}
          </h2>
          {teaser ? (
            <p className="mt-3 [font-family:var(--font-crimson)] text-lg leading-relaxed text-[var(--secondary-foreground)]">
              {teaser}
            </p>
          ) : null}
          {chips.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {chips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-[var(--border)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
                >
                  {chip}
                </span>
              ))}
            </div>
          ) : null}
          <span className="mt-5 inline-flex items-center gap-1.5 font-medium text-[var(--primary)]">
            {viewPiece}
            <span aria-hidden>→</span>
          </span>
        </div>
        <div className="order-1 md:order-2">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
            <img
              src={photo.small}
              alt={displayName}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-2xl object-cover transition-transform duration-500 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="aspect-[4/3] w-full rounded-2xl bg-[var(--muted)]" />
          )}
        </div>
      </Link>
    </div>
  );
}
