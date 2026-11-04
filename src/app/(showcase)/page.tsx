import Link from "next/link";
import { connection } from "next/server";
import { collectionNameFor, taglineFor, whatsappEnquireUrl } from "@/lib/showcase/settings";
import { getShowcaseView } from "@/lib/showcase/language";
import { CATEGORY_LABELS, piecesCount, STRINGS } from "@/lib/showcase/i18n";
import {
  groupShowcaseByCategory,
  listShowcaseItems,
  listTopShowcaseItems,
  nameFor,
} from "@/lib/showcase/public-items";
import { sectionMeta } from "./category-meta";
import { WhatsAppButton } from "./whatsapp-button";
import SideRays from "@/components/SideRays";
import { TopPicksAccordion } from "./top-picks-accordion";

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
      <section className="relative flex h-[100svh] items-end overflow-hidden bg-[#111111]">
        {settings.heroUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
          <img
            src={settings.heroUrl}
            alt={`${settings.collectionName} — hero`}
            fetchPriority="high"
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
          origin="top-right"
          rayColor1="#fff7d6"
          rayColor2="#ffdb00"
          followMouse
        />
        {/* The CTA anchored to the VIEWPORT's bottom-left corner — never the
            centered container's edge, which on wide monitors reads as
            mid-screen. On phones it stretches between the screen margins so
            its right edge can never be cut. */}
        <div className="absolute bottom-8 left-6 right-6 md:bottom-10 md:left-10 md:right-auto md:w-[28rem]">
          <div className="w-full rounded-lg border border-white/40 bg-white/5 p-8 text-white backdrop-blur-sm">
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-white md:text-4xl">
              {collectionNameFor(lang, settings)}
            </h1>
            <p className="mt-2 text-base leading-snug text-white/80">{t.heroLine}</p>
            {taglineFor(lang, settings) ? (
              <p className="mt-3 text-lg leading-snug text-white/85">
                {taglineFor(lang, settings)}
              </p>
            ) : null}
            <div className="mt-5 flex items-center gap-3">
              <span className="text-sm text-white/85">{t.contactLine}</span>
              <WhatsAppButton
                url={heroCta}
                label={t.whatsappCta}
                variant="pill"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-sm font-semibold text-white transition-transform hover:scale-105"
              />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-16 pb-16 pt-16 md:gap-20">

      {/* The family's hand-picked highlights (ticket 08) — a 3D ring on
          desktop, a swipeable depth stack on phones; hidden entirely until
          something is picked. */}
      {topItems.length > 0 ? (
        <section className="px-6 md:px-10" aria-label={t.topPicks}>
          <h2 className="text-2xl font-bold tracking-tight">{t.topPicks}</h2>
          <div className="mt-6">
            <TopPicksAccordion
              picks={topItems
                .filter((item) => item.photos[0])
                .map((item) => ({
                  slug: item.slug ?? item.id,
                  name: nameFor(lang, item),
                  image: item.photos[0]!.small,
                }))}
            />
          </div>
        </section>
      ) : null}

      {/* The ledger (Owner, 2026-11-05): category cards after the top picks —
          each card opens the category's numbered page at /category/<slug>.
          Replaces the alternating category walls. Empty categories hide
          themselves and reappear with the first piece cataloged. */}
      <section aria-labelledby="ledger-h" className="px-6 md:px-10">
        <h2
          id="ledger-h"
          className="[font-family:var(--font-cormorant)] text-4xl font-semibold tracking-tight text-[#2b2419] md:text-5xl"
        >
          {t.ledgerHeading}
        </h2>
        <div className="mt-10 grid grid-cols-2 gap-6 md:grid-cols-4 md:gap-7">
          {sections.map(({ category, items }, index) => {
            const { slug } = sectionMeta(category);
            const lead = items[0];
            const tint = ["#efe6d6", "#f3e7d0", "#f1eadb", "#e5dac5"][index % 4];
            return (
              <Link key={category} href={`/category/${slug}`} className="group block">
                <div className="relative aspect-[4/5] overflow-hidden bg-[#f1eadb]">
                  {lead ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
                    <img
                      src={lead.photos[0]?.small}
                      alt={nameFor(lang, lead)}
                      loading="lazy"
                      className="h-full w-full object-cover grayscale contrast-[1.1] transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  ) : null}
                  <span
                    aria-hidden
                    className="absolute inset-0 opacity-80"
                    style={{ background: tint, mixBlendMode: "multiply" }}
                  />
                </div>
                <div className="mt-3 [font-family:var(--font-cormorant)] text-xl font-semibold text-[#2b2419]">
                  {CATEGORY_LABELS[lang][category]}
                </div>
                <div className="mt-0.5 [font-family:var(--font-crimson)] text-sm text-[#6b5d49]">
                  {piecesCount(lang, items.length)}
                </div>
              </Link>
            );
          })}
        </div>
      </section>
      </div>
    </>
  );
}
