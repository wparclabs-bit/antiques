import { connection } from "next/server";
import { collectionNameFor, whatsappEnquireUrl } from "@/lib/showcase/settings";
import { getShowcaseView } from "@/lib/showcase/language";
import {
  groupShowcaseByCategory,
  listShowcaseItems,
} from "@/lib/showcase/public-items";
import { STRINGS } from "@/lib/showcase/i18n";
import { sectionMeta } from "./category-meta";
import { SiteNavbar } from "./site-navbar";
import { themeInitScript } from "./theme-toggle";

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
    <div className="min-h-dvh bg-white text-[#111111] dark:bg-[#131311] dark:text-[#f5f4f0]">
      <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      <SiteNavbar
        collectionName={collectionNameFor(lang, settings)}
        categories={navCategories}
        lang={lang}
        whatsappUrl={whatsappUrl}
        whatsappLabel={t.sidebarCta}
      />
      <main>{children}</main>
      <footer className="border-t border-black/10 px-6 py-8 text-sm text-black/55 md:px-10 dark:border-white/15 dark:text-white/55">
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
    </div>
  );
}
