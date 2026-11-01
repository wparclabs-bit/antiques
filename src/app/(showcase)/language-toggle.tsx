"use client";

import { setShowcaseLanguage } from "@/lib/showcase/actions";
import type { Lang } from "@/lib/showcase/i18n";

// EN·ID switch (ticket 06): a server action writes the language cookie and
// the per-request pages re-render in the chosen language. A form with two
// named submit buttons — no client state to drift.
export function LanguageToggle({ lang, onDark }: { lang: Lang; onDark?: boolean }) {
  return (
    <form
      action={setShowcaseLanguage}
      className={`flex overflow-hidden rounded-lg border ${
        onDark ? "border-white/30" : "border-black/15 dark:border-white/20"
      }`}
    >
      {(["en", "id"] as const).map((code) => (
        <button
          key={code}
          type="submit"
          name="lang"
          value={code}
          aria-pressed={lang === code}
          className={`cursor-pointer px-2.5 py-1 text-xs font-bold uppercase tracking-wide transition-colors ${
            lang === code
              ? "bg-[#111111] text-[#ffdb00] dark:bg-[#ffdb00] dark:text-[#111111]"
              : onDark
                ? "bg-transparent text-white/75 hover:text-white"
                : "bg-transparent text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
          }`}
        >
          {code}
        </button>
      ))}
    </form>
  );
}
