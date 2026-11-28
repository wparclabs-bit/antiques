import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { connection } from "next/server";
import { templateFor } from "@/lib/catalog/categories";
import {
  getShowcaseItem,
  nameFor,
  storyFor,
  storyTeaser,
} from "@/lib/showcase/public-items";
import {
  collectionNameFor,
  whatsappEnquireUrl,
} from "@/lib/showcase/settings";
import { getShowcaseView } from "@/lib/showcase/language";
import { absolutePieceUrl } from "@/lib/showcase/links";
import { CATEGORY_LABELS, enquireMessage, STRINGS } from "@/lib/showcase/i18n";
import { WhatsAppButton } from "../../whatsapp-button";
import { PiecePhotos } from "../photos";

// The public page behind "View piece →" (ticket 05): gallery, story,
// condition, the category's details, and the WhatsApp enquire button. Its
// whole purpose is being shared in a chat, so Open Graph metadata carries
// the piece's name and first photo. Hidden states (Draft, Sold, Shipped)
// and unknown ids simply have no page here.
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/piece/[id]">) {
  // Per request (like the cockpit pages): declare the dynamic boundary
  // before any Prisma call, whose engine ids are unstable during prerender.
  await connection();
  const { id } = await params;
  const [item, view] = await Promise.all([getShowcaseItem(id), getShowcaseView()]);
  const { settings, lang } = view;
  if (!item) return { title: collectionNameFor(lang, settings) };

  return {
    title: `${nameFor(lang, item)} — ${collectionNameFor(lang, settings)}`,
    description: storyTeaser(storyFor(lang, item)) ?? undefined,
    openGraph: item.photos[0] ? { images: [item.photos[0].url] } : undefined,
  };
}

export default async function PiecePage({ params }: PageProps<"/piece/[id]">) {
  await connection();
  const { id } = await params;
  const [item, view] = await Promise.all([getShowcaseItem(id), getShowcaseView()]);
  const { settings, lang } = view;
  if (!item) notFound();
  // The slug is the canonical address: id links (older shares) and stale
  // slugs (after a rename) land here and are sent on permanently.
  if (item.slug && item.slug !== id) {
    permanentRedirect(`/piece/${item.slug}`);
  }

  const t = STRINGS[lang];
  const displayName = nameFor(lang, item);
  const template = templateFor(item.category);
  // The request message carries the piece's canonical address, so the chat
  // shows the photo preview card and survives being read on another device.
  const enquire = whatsappEnquireUrl(
    settings.whatsappNumber,
    enquireMessage(lang, displayName, await absolutePieceUrl(item.slug, item.id))
  );

  return (
    <div className="flex flex-col gap-10 pb-16 pt-24 md:pt-28">
      <div className="px-6 md:px-10">
        <Link
          href="/"
          className="text-sm text-black/55 underline-offset-2 hover:underline dark:text-white/55"
        >
          ← {t.back}
        </Link>
      </div>

      {/* Gallery: the lead photo large, the rest clickable to swap in. */}
      <section className="px-6 md:px-10">
        <PiecePhotos
          photos={item.photos}
          name={displayName}
          photosLabel={t.photos}
        />
      </section>

      <section className="flex flex-col gap-8 px-6 md:px-10">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold uppercase tracking-wide text-black/55 dark:text-white/55">
            {CATEGORY_LABELS[lang][item.category]}
          </p>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{displayName}</h1>
        </div>

        {storyFor(lang, item) ? (
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-bold tracking-tight">{t.story}</h2>
            <p className="whitespace-pre-line leading-relaxed text-black/75 dark:text-white/75">
              {storyFor(lang, item)}
            </p>
          </div>
        ) : null}

        {item.conditionNotes ? (
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-bold tracking-tight">{t.condition}</h2>
            <p className="whitespace-pre-line leading-relaxed text-black/75 dark:text-white/75">
              {item.conditionNotes}
            </p>
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-bold tracking-tight">{t.details}</h2>
          <dl className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
            {template.fields.map((field) => {
              const value = item.attributes[field.key];
              return (
                <div key={field.key} className="flex flex-col border-b border-black/5 py-2 dark:border-white/10">
                  <dt className="text-xs uppercase tracking-wide text-black/55 dark:text-white/55">
                    {lang === "id" ? field.labelId : field.label}
                    {field.unit ? ` (${field.unit})` : ""}
                  </dt>
                  <dd className="text-sm">
                    {value === undefined ? "—" : `${value}${field.unit ? ` ${field.unit}` : ""}`}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        <WhatsAppButton
          url={enquire}
          label={t.enquire}
          className="inline-flex w-fit items-center justify-center rounded-full bg-[#ffdb00] px-8 py-4 text-base font-bold text-[#111111] transition-opacity hover:opacity-85"
        />
      </section>
    </div>
  );
}
