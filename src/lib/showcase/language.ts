import { cookies } from "next/headers";
import { getShowcaseSettings } from "./settings";
import type { Lang } from "./i18n";

// The visitor's language lives in a cookie (ticket 06): server-rendered
// strings, no locale routing, remembered between visits. Default English.
export const SHOWCASE_LANG_COOKIE = "showcase_lang";

export async function getShowcaseLanguage(): Promise<Lang> {
  const jar = await cookies();
  return jar.get(SHOWCASE_LANG_COOKIE)?.value === "id" ? "id" : "en";
}

// Settings and language always travel together — every Showcase page opens
// with both. One cached call returns the pair.
export async function getShowcaseView(): Promise<{
  settings: Awaited<ReturnType<typeof getShowcaseSettings>>;
  lang: Lang;
}> {
  const [settings, lang] = await Promise.all([
    getShowcaseSettings(),
    getShowcaseLanguage(),
  ]);
  return { settings, lang };
}
