import Link from "next/link";
import { connection } from "next/server";
import { whatsappEnquireUrl } from "@/lib/showcase/settings";
import { getShowcaseView } from "@/lib/showcase/language";
import { groupShowcaseByCategory, listShowcaseItems } from "@/lib/showcase/public-items";
import { CATEGORY_LABELS, STRINGS } from "@/lib/showcase/i18n";
import { CATEGORY_SECTIONS } from "./category-meta";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle, themeInitScript } from "./theme-toggle";
import { WhatsAppButton } from "./whatsapp-button";

// The Showcase shell (ADR-0004): everything outside /family is public. A
// narrow left sidebar on desktop — wordmark, the eight categories, the two
// toggles, WhatsApp — collapsing to an icon-only bottom bar on phones, with
// the toggles riding the slim top header instead (nine items do not fit a
// thumb bar). The IKEA-inspired public look lives here: flat white, ink
// text, one yellow accent, 8px radii, no shadows.
export default async function ShowcaseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Per request: dynamic boundary before Prisma (see the piece page).
  await connection();
  const { settings, lang } = await getShowcaseView();
  // Empty categories hide themselves (Owner's decision, 2026-11-01): the
  // sidebar and the phone bottom bar list only categories with pieces.
  const visibleCategories = new Set(
    groupShowcaseByCategory(await listShowcaseItems()).map((s) => s.category)
  );
  const t = STRINGS[lang];
  const sidebarCta = whatsappEnquireUrl(settings.whatsappNumber, t.sidebarCtaBody);

  return (
    <div className="min-h-dvh bg-white text-[#111111] dark:bg-[#131311] dark:text-[#f5f4f0]">
      <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      <div className="mx-auto flex w-full max-w-[1440px]">
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-black/10 dark:border-white/15 md:flex">
          <Link
            href="/"
            className="block px-5 py-5 text-lg font-bold leading-tight tracking-tight"
          >
            {settings.collectionName}
          </Link>
          <nav aria-label="Categories" className="flex flex-col gap-0.5 px-3">
            {CATEGORY_SECTIONS.filter(({ category }) => visibleCategories.has(category)).map(({ category, slug, Icon }) => (
              <a
                key={slug}
                href={`#${slug}`}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-black/70 transition-colors hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <Icon aria-hidden className="size-4" />
                {CATEGORY_LABELS[lang][category]}
              </a>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-3 px-5 pb-5">
            <div className="flex items-center gap-2">
              <LanguageToggle lang={lang} />
              <ThemeToggle />
            </div>
            <WhatsAppButton
              url={sidebarCta}
              label={t.sidebarCta}
              className="inline-flex items-center justify-center rounded-lg bg-[#ffdb00] px-4 py-2.5 text-sm font-bold text-[#111111] transition-opacity hover:opacity-85"
            />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Phone: the toggles live up here; the bottom bar carries only the
              eight category icons. */}
          <header className="flex items-center justify-between gap-3 border-b border-black/10 px-4 py-3 md:hidden dark:border-white/15">
            <Link href="/" className="text-base font-bold leading-tight tracking-tight">
              {settings.collectionName}
            </Link>
            <div className="flex shrink-0 items-center gap-2">
              <LanguageToggle lang={lang} />
              <ThemeToggle />
            </div>
          </header>

          <main>{children}</main>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 px-6 py-8 pb-24 text-sm text-black/55 md:px-10 md:pb-8 dark:border-white/15 dark:text-white/55">
            <span>
              © {new Date().getFullYear()} {settings.collectionName} · {t.curated}
            </span>
            <Link
              href="/family/login"
              className="underline-offset-2 hover:underline"
            >
              {t.familyLogin}
            </Link>
          </footer>

          {/* Phone bottom bar: icon-only, one tap per category. */}
          <nav
            aria-label="Categories"
            className="fixed inset-x-0 bottom-0 z-40 flex border-t border-black/10 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-white/15 dark:bg-[#131311]"
          >
            {CATEGORY_SECTIONS.filter(({ category }) => visibleCategories.has(category)).map(({ category, slug, Icon }) => (
              <a
                key={slug}
                href={`#${slug}`}
                aria-label={CATEGORY_LABELS[lang][category]}
                className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 py-2.5 text-black/70 transition-colors hover:text-black dark:text-white/70 dark:hover:text-white"
              >
                <Icon aria-hidden className="size-5" />
              </a>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
