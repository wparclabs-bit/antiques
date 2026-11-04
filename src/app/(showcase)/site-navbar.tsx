"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Lang } from "@/lib/showcase/i18n";
import { CATEGORY_LABELS } from "@/lib/showcase/i18n";
import type { ItemCategory } from "@/generated/prisma/enums";
import { WhatsAppButton } from "./whatsapp-button";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

// The Showcase navbar, blended into the hero (Owner's 2026-11-01 update,
// after the CoFounder reference): transparent with white text while the
// hero is under it, turning solid the moment the visitor scrolls or on
// pages without a hero (the piece pages). Flat buttons with visible
// borders, CoFounder style.
export function SiteNavbar({
  collectionName,
  categories,
  lang,
  whatsappUrl,
  whatsappLabel,
}: {
  collectionName: string;
  categories: Array<{ category: ItemCategory; slug: string }>;
  lang: Lang;
  whatsappUrl: string | null;
  whatsappLabel: string;
}) {
  const pathname = usePathname();
  const overHero = pathname === "/";
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 32);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Blended = over the hero, white text. Solid = after scroll or on pages
  // without a hero. Both carry the Owner's 5%-opacity glass — the blur and
  // the border keep the bar readable on any background.
  const blended = overHero && !scrolled;
  const surface = blended
    ? "border-white/15 bg-white/5 text-white backdrop-blur-sm"
    : "border-[var(--border)]/60 bg-[var(--card)]/5 text-[var(--foreground)] backdrop-blur-sm dark:border-white/15 dark:bg-[#131311]/5 dark:text-[#f5f4f0]";
  const linkTone = blended
    ? "text-white/80 hover:bg-white/10 hover:text-white"
    : "text-black/70 hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white";

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b transition-colors duration-300 ${surface}`}
    >
      <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-3 px-4 md:px-10">
        <Link
          href="/"
          className="shrink-0 truncate text-sm font-bold leading-tight tracking-tight md:text-lg"
        >
          {collectionName}
        </Link>

        {/* Desktop: the categories as anchor links. */}
        <nav
          aria-label="Categories"
          className="hidden min-w-0 items-center gap-1 lg:flex"
        >
          {categories.map(({ category, slug }) => (
            <a
              key={slug}
              href={`/category/${slug}`}
              className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-medium transition-colors ${linkTone}`}
            >
              {CATEGORY_LABELS[lang][category]}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <LanguageToggle lang={lang} onDark={blended} />
          <ThemeToggle onDark={blended} />
          <WhatsAppButton url={whatsappUrl} label={whatsappLabel} />
        </div>
      </div>
    </header>
  );
}
