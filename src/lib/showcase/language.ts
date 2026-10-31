import { cookies } from "next/headers";
import type { Lang } from "./i18n";

// The visitor's language lives in a cookie (ticket 06): server-rendered
// strings, no locale routing, remembered between visits. Default English.
export const SHOWCASE_LANG_COOKIE = "showcase_lang";

export async function getShowcaseLanguage(): Promise<Lang> {
  const jar = await cookies();
  return jar.get(SHOWCASE_LANG_COOKIE)?.value === "id" ? "id" : "en";
}
