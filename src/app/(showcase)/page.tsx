import Link from "next/link";
import { connection } from "next/server";
import { collectionNameFor, taglineFor, whatsappEnquireUrl } from "@/lib/showcase/settings";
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
import { sectionMeta } from "./category-meta";
import { WhatsAppButton } from "./whatsapp-button";
import SideRays from "@/components/SideRays";

// The public Showcase landing (ticket 04, redesigned 2026-11-01): a
// full-screen hero — the family photo with Side Rays shimmering over it —
// carrying the white 80% CTA card (ink text, green WhatsApp icon), then the
// categories with pieces as alternating editorial cards. Reads only through
// the public wall (ticket 03) and the settings helper — the ADR-0004 rule.
// Language comes from the cookie (ticket 06).
export const instant = false;

export async function generateMetadata() {
  // Per request: dynamic boundary before Prisma (see the piece page).
  await connection();
  const { settings, lang } = await getShowcaseView();
  return {
    title: collectionNameFor(lang, settings),
    description: taglineFor(lang, settings) ?? undefined,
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
  const sections = groupShowcaseByCategory(items);

  return (
    <>
      {/* Hero: full screen. The family photo full-bleed, Side Rays washing
          over it, and the white 80% CTA card (ink text, green WhatsApp icon)
          resting left-center. */}
      <section className="relative flex h-[100svh] items-stretch overflow-hidden">
        {settings.heroUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
          <img
            src={settings.heroUrl}
            alt={`${settings.collectionName} — hero`}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#1c1c19] via-[#3a352c] to-[#111111]" />
        )}
        <div aria-hidden className="absolute inset-0 bg-black/25" />
        {/* Sun rays: the animated shafts continue the photo's own sunlight —
            origin top-left, where the glow between the windows sits. */}
        <SideRays
          className="pointer-events-none absolute inset-0"
          opacity={0.7}
          origin="top-left"
          rayColor1="#fff7d6"
          rayColor2="#ffdb00"
          followMouse
        />
        {/* The CTA pinned to the viewport's bottom-left corner. */}
          <div className="absolute bottom-8 left-6 w-full max-w-md rounded-lg border border-white/40 bg-white/10 p-8 text-white backdrop-blur-sm md:left-10">
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-white md:text-4xl">
              {collectionNameFor(lang, settings)}
            </h1>
            {taglineFor(lang, settings) ? (
              <p className="mt-3 text-lg leading-snug text-white/85">
                {taglineFor(lang, settings)}
              </p>
            ) : null}
          <div className="mt-5 flex items-center gap-3">
            <span className="text-sm text-white/85">{t.contactLine}</span>
            <WhatsAppButton
              url={heroCta}
              label={t.sidebarCta}
              className="inline-flex size-11 items-center justify-center rounded-full bg-[#25D366] text-white transition-transform hover:scale-110"
            />
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-16 pb-16 pt-16 md:gap-20">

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

      {/* One section per category that has pieces — empty categories hide
          themselves and reappear with the first piece cataloged. */}
      {sections.map(({ category, items }) => {
        const { slug, Icon } = sectionMeta(category);
        return (
          <section key={category} id={slug} className="scroll-mt-24 px-6 md:px-10">
            <h2 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
              <Icon aria-hidden className="size-6" />
              {CATEGORY_LABELS[lang][category]}
            </h2>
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
          </section>
        );
      })}
      </div>
    </>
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
