import { connection } from "next/server";
import { Cormorant_Garamond, Crimson_Pro } from "next/font/google";
import { collectionNameFor, whatsappEnquireUrl } from "@/lib/showcase/settings";
import { getShowcaseView } from "@/lib/showcase/language";
import {
  groupShowcaseByCategory,
  listShowcaseItems,
} from "@/lib/showcase/public-items";
import { CATEGORY_LABELS, STRINGS } from "@/lib/showcase/i18n";
import { sectionMeta } from "./category-meta";
import { SiteNavbar } from "./site-navbar";
import { themeInitScript } from "./theme-toggle";

// The warm-archive faces (design-system/antiques/MASTER.md): Cormorant
// Garamond for headings, Crimson Pro for running text — used by the
// ledger cards and the category pages via the CSS variables below.
const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-cormorant",
  display: "swap",
});
const crimson = Crimson_Pro({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-crimson",
  display: "swap",
});

// The Showcase shell (ADR-0004): everything outside /family is public.
// Owner's 2026-11-01 redesign: the side navbar is gone — a flat top navbar
// (wordmark, category anchors, toggles, green WhatsApp icon) overlays a
// full-screen hero, and the pages run full-bleed with their own content
// containers. Empty categories hide themselves everywhere.
export default async function ShowcaseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Per request: dynamic boundary before Prisma (see the piece page).
  await connection();
  const [{ settings, lang }, items] = await Promise.all([
    getShowcaseView(),
    listShowcaseItems(),
  ]);
  const t = STRINGS[lang];
  const whatsappUrl = whatsappEnquireUrl(settings.whatsappNumber, t.sidebarCtaBody);
  const navCategories = groupShowcaseByCategory(items).map((section) => ({
    category: section.category,
    slug: sectionMeta(section.category).slug,
  }));

  return (
    <div className={`${cormorant.variable} ${crimson.variable} min-h-dvh bg-[var(--background)] text-[var(--foreground)] dark:bg-[#131311] dark:text-[#f5f4f0]`}>
      <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      {/* Every image on the Showcase comes from Cloudinary — open the
          connection before the first render asks for it. */}
      <link rel="preconnect" href="https://res.cloudinary.com" />
      <link rel="dns-prefetch" href="https://res.cloudinary.com" />
      <SiteNavbar
        collectionName={collectionNameFor(lang, settings)}
        categories={navCategories}
        lang={lang}
        whatsappUrl={whatsappUrl}
        whatsappLabel={t.sidebarCta}
      />
      <main>{children}</main>
      <footer className="border-t border-black/10 px-6 pb-24 pt-8 text-sm text-black/55 md:px-10 md:pb-8 dark:border-white/15 dark:text-white/55">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <span>
            © {new Date().getFullYear()} {collectionNameFor(lang, settings)} · {t.curated}
          </span>
          <a
            href="/family/login"
            className="underline-offset-2 hover:underline"
          >
            {t.familyLogin}
          </a>
        </div>
      </footer>
      {/* The phone bottom bar is back (Owner, 2026-11-01): icon-only, one tap
          per category with pieces. */}
      <nav
        aria-label="Categories"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-[var(--border)] bg-[var(--card)]/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-white/15 dark:bg-[#131311]/90"
      >
        {navCategories.map(({ category, slug }) => {
          const { Icon } = sectionMeta(category);
          return (
            <a
              key={slug}
              href={`/category/${slug}`}
              aria-label={CATEGORY_LABELS[lang][category]}
              className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 py-2.5 text-black/70 hover:text-black dark:text-white/70 dark:hover:text-white"
            >
              <Icon aria-hidden className="size-5" />
            </a>
          );
        })}
      </nav>
    </div>
  );
}
