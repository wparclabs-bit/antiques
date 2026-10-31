import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { templateFor } from "@/lib/catalog/categories";
import { getShowcaseItem, storyFor, storyTeaser } from "@/lib/showcase/public-items";
import { getShowcaseSettings, whatsappEnquireUrl } from "@/lib/showcase/settings";
import { getShowcaseLanguage } from "@/lib/showcase/language";
import { CATEGORY_LABELS, enquireMessage, STRINGS } from "@/lib/showcase/i18n";
import { WhatsAppButton } from "../../whatsapp-button";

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
  const [item, settings, lang] = await Promise.all([
    getShowcaseItem(id),
    getShowcaseSettings(),
    getShowcaseLanguage(),
  ]);
  if (!item) return { title: settings.collectionName };

  return {
    title: `${item.name} — ${settings.collectionName}`,
    description: storyTeaser(storyFor(lang, item)) ?? undefined,
    openGraph: item.photos[0] ? { images: [item.photos[0].url] } : undefined,
  };
}

export default async function PiecePage({ params }: PageProps<"/piece/[id]">) {
  await connection();
  const { id } = await params;
  const [item, settings, lang] = await Promise.all([
    getShowcaseItem(id),
    getShowcaseSettings(),
    getShowcaseLanguage(),
  ]);
  if (!item) notFound();

  const t = STRINGS[lang];
  const template = templateFor(item.category);
  const enquire = whatsappEnquireUrl(settings.whatsappNumber, enquireMessage(lang, item.name));
  const [mainPhoto, ...restPhotos] = item.photos;

  return (
    <div className="flex flex-col gap-10 pb-16 pt-8 md:pt-10">
      <div className="px-6 md:px-10">
        <Link
          href="/"
          className="text-sm text-black/55 underline-offset-2 hover:underline dark:text-white/55"
        >
          ← {t.back}
        </Link>
      </div>

      {/* Gallery: the lead photo large, the rest in a strip. */}
      <section className="flex flex-col gap-3 px-6 md:px-10">
        <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#f6f5f2] md:aspect-[16/9] dark:border-white/15 dark:bg-[#1c1c19]">
          {mainPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
            <img
              src={mainPhoto.url}
              alt={item.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="px-6 text-center text-sm text-black/40 dark:text-white/40">
              {item.name}
            </span>
          )}
        </div>
        {restPhotos.length > 0 ? (
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-5 md:grid-cols-6">
            {restPhotos.map((photo, index) => (
              // eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already
              <img
                key={photo.url}
                src={photo.url}
                alt={`${item.name} — ${t.gallery.toLowerCase()} ${index + 2}`}
                loading="lazy"
                className="aspect-square w-full rounded-lg border border-black/10 object-cover dark:border-white/15"
              />
            ))}
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-8 px-6 md:px-10">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold uppercase tracking-wide text-black/55 dark:text-white/55">
            {CATEGORY_LABELS[lang][item.category]}
          </p>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{item.name}</h1>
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
                    {field.label}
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
