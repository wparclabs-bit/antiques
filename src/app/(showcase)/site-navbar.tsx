"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import type { Lang } from "@/lib/showcase/i18n";
import { CATEGORY_LABELS } from "@/lib/showcase/i18n";
import type { ItemCategory } from "@/generated/prisma/enums";
import { WhatsAppButton } from "./whatsapp-button";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

// The Showcase navbar (Owner's 2026-11-01 redesign): flat top bar after the
// CoFounder reference — wordmark left, category anchor links across, toggles
// and the green WhatsApp icon right, a visible bottom border. On phones the
// categories fold into a hamburger panel. The old side navbar is gone.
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
  const [open, setOpen] = useState(false);

  const links = categories.map(({ category, slug }) => ({
    slug,
    label: CATEGORY_LABELS[lang][category],
  }));

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-black/10 bg-white/85 backdrop-blur dark:border-white/15 dark:bg-[#131311]/85">
      <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 md:px-10">
        <Link
          href="/"
          className="shrink-0 text-base font-bold leading-tight tracking-tight md:text-lg"
        >
          {collectionName}
        </Link>

        {/* Desktop: the categories as anchor links. */}
        <nav aria-label="Categories" className="hidden min-w-0 items-center gap-1 lg:flex">
          {links.map(({ slug, label }) => (
            <a
              key={slug}
              href={`#${slug}`}
              className="cursor-pointer rounded-lg px-3 py-2 text-sm font-medium text-black/70 transition-colors hover:bg-black/5 hover:text-black dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <LanguageToggle lang={lang} />
          <ThemeToggle />
          <WhatsAppButton url={whatsappUrl} label={whatsappLabel} />
          {/* Hamburger — phones only. */}
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label={open ? "Close the menu" : "Open the menu"}
            className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-black/15 text-black/70 transition-colors hover:text-black lg:hidden dark:border-white/20 dark:text-white/70 dark:hover:text-white"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {/* Phone panel: the categories, under the bar. */}
      {open ? (
        <nav
          aria-label="Categories"
          className="border-t border-black/10 bg-white/95 px-4 py-3 lg:hidden dark:border-white/15 dark:bg-[#131311]/95"
        >
          <ul className="flex flex-col">
            {links.map(({ slug, label }) => (
              <li key={slug}>
                <a
                  href={`#${slug}`}
                  onClick={() => setOpen(false)}
                  className="block cursor-pointer rounded-lg px-3 py-2.5 text-sm font-medium text-black/75 hover:bg-black/5 dark:text-white/75 dark:hover:bg-white/10"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
