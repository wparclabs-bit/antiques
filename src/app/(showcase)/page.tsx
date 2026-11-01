import Link from "next/link";
import { connection } from "next/server";
import { whatsappEnquireUrl } from "@/lib/showcase/settings";
import { getShowcaseView } from "@/lib/showcase/language";
import { CATEGORY_LABELS, STRINGS } from "@/lib/showcase/i18n";
import {
  groupShowcaseByCategory,
  listShowcaseItems,
  listTopShowcaseItems,
  nameFor,
  storyFor,
  storyTeaser,
  type ShowcaseItem,
} from "@/lib/showcase/public-items";
import { CATEGORY_SECTIONS } from "./category-meta";
import { WhatsAppButton } from "./whatsapp-button";

// The public Showcase landing (ticket 04): the family-made hero beside the
// yellow CTA card, then every category as a section of alternating editorial
// cards. Reads only through the public wall (ticket 03) and the settings
// helper — the ADR-0004 rule. Language comes from the cookie (ticket 06).
export const instant = false;

export async function generateMetadata() {
  // Per request: dynamic boundary before Prisma (see the piece page).
  await connection();
  const { settings } = await getShowcaseView();
  return {
    title: settings.collectionName,
    description: settings.tagline ?? undefined,
  };
}

export default async function ShowcaseLanding() {
  // Per request: dynamic boundary before Prisma (same as the piece page).
  await connection();
  const [view, items, topItems] = await Promise.all([
    getShowcaseView(),
    listShowcaseItems(),
    listTopShowcaseItems(),
  ]);
  const { settings, lang } = view;
  const t = STRINGS[lang];
  const heroCta = whatsappEnquireUrl(settings.whatsappNumber, t.sidebarCtaBody);
  const itemsByCategory = new Map(
    groupShowcaseByCategory(items).map((section) => [section.category, section.items])
  );

  return (
    <div className="flex flex-col gap-16 pb-16 pt-8 md:gap-20 md:pt-10">
      {/* Hero: ⅔ the family's image, ⅓ the yellow card. */}
      <section className="grid gap-5 px-6 md:grid-cols-3 md:px-10">
        <div className="flex aspect-[3/2] items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#f6f5f2] md:col-span-2 dark:border-white/15 dark:bg-[#1c1c19]">
          {settings.heroUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
            <img
              src={settings.heroUrl}
              alt={`${settings.collectionName} — hero`}
              className="h-full w-full object-cover"
            />
          ) : (
            <p className="max-w-xs px-6 text-center text-sm text-black/40 dark:text-white/40">
              The family&rsquo;s hero image will hang here — a piece of the
              collection, chosen with care.
            </p>
          )}
        </div>
        <div className="flex flex-col justify-center gap-4 rounded-lg bg-[#ffdb00] p-8 text-[#111111]">
          <h1 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
            {settings.collectionName}
          </h1>
          {settings.tagline ? <p className="text-lg leading-snug">{settings.tagline}</p> : null}
          <WhatsAppButton
            url={heroCta}
            label={t.sidebarCta}
            className="mt-2 inline-flex w-fit items-center justify-center rounded-full bg-[#111111] px-6 py-3 font-bold text-white transition-opacity hover:opacity-85"
          />
        </div>
      </section>

      {/* The family's hand-picked "Top 5" (ticket 08) — a compact strip right
          under the hero; hidden entirely until something is picked. */}
      {topItems.length > 0 ? (
        <section className="px-6 md:px-10" aria-label={t.topPicks}>
          <h2 className="text-2xl font-bold tracking-tight">{t.topPicks}</h2>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {topItems.map((item) => (
              <Link
                key={item.id}
                href={`/piece/${item.slug ?? item.id}`}
                className="group"
              >
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#f6f5f2] dark:border-white/15 dark:bg-[#1c1c19]">
                  {item.photos[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
                    <img
                      src={item.photos[0].small}
                      alt={nameFor(lang, item)}
                      loading="lazy"
                      className="h-full w-full object-cover transition-opacity group-hover:opacity-90"
                    />
                  ) : (
                    <span className="px-3 text-center text-xs text-black/40 dark:text-white/40">
                      {nameFor(lang, item)}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm font-bold leading-snug group-hover:underline">
                  {nameFor(lang, item)}
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* One section per category, in template order — empty ones included. */}
      {CATEGORY_SECTIONS.map(({ category, slug, Icon }) => {
        const items = itemsByCategory.get(category) ?? [];
        return (
          <section key={category} id={slug} className="scroll-mt-6 px-6 md:px-10">
            <h2 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
              <Icon aria-hidden className="size-6" />
              {CATEGORY_LABELS[lang][category]}
            </h2>
            {items.length === 0 ? (
              <p className="mt-6 text-sm text-black/55 dark:text-white/55">
                {t.comingSoon}
              </p>
            ) : (
              <div className="mt-8 flex flex-col gap-12 md:gap-14">
                {items.map((item, position) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    flip={position % 2 === 1}
                    lang={lang}
                    viewPiece={t.viewPiece}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// The editorial card: picture and words side by side, sides alternating —
// every piece gets presence, like a boutique rather than a grid.
function ItemCard({
  item,
  flip,
  lang,
  viewPiece,
}: {
  item: ShowcaseItem;
  flip: boolean;
  lang: "en" | "id";
  viewPiece: string;
}) {
  const photo = item.photos[0];
  const displayName = nameFor(lang, item);
  const teaser = storyTeaser(storyFor(lang, item));
  return (
    <Link
      href={`/piece/${item.slug ?? item.id}`}
      className="group grid items-center gap-5 md:grid-cols-2 md:gap-10"
    >
      <div
        className={`flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#f6f5f2] md:aspect-[3/2] dark:border-white/15 dark:bg-[#1c1c19] ${
          flip ? "md:order-2" : ""
        }`}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
          <img
            src={photo.small}
            alt={displayName}
            loading="lazy"
            className="h-full w-full object-cover transition-opacity group-hover:opacity-90"
          />
        ) : (
          <span className="px-6 text-center text-sm text-black/40 dark:text-white/40">
            {displayName}
          </span>
        )}
      </div>
      <div className={`flex flex-col gap-2 ${flip ? "md:order-1" : ""}`}>
        <h3 className="text-xl font-bold tracking-tight group-hover:underline md:text-2xl">
          {displayName}
        </h3>
        {teaser ? (
          <p className="leading-relaxed text-black/60 dark:text-white/60">{teaser}</p>
        ) : null}
        <span className="mt-1 inline-flex w-fit items-center gap-1.5 border-b-2 border-[#111111] pb-0.5 text-sm font-bold dark:border-[#ffdb00]">
          {viewPiece}
          <span aria-hidden>→</span>
        </span>
        <span className="sr-only">{CATEGORY_LABELS[lang][item.category]}</span>
      </div>
    </Link>
  );
}
