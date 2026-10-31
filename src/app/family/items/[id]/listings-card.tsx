import type { ListingsView } from "@/lib/listings/actions";
import type { SocialDrafts } from "@/lib/social/drafts";
import { attachmentUrl } from "@/lib/photos/cloudinary";
import { formatDate, formatIdr, formatMoney } from "@/lib/catalog/display";
import type { ListingStatus } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  CopyPackageButton,
  ListingStatusButton,
  RecordListingForm,
  type MarketplaceOption,
} from "./listing-forms";

// Listings & draft packages (ticket 06), restructured by the dossier
// (ticket 10): the offers, prices, floors, and marketplace packages render
// in the item's Sale tab, while the social drafts generated FROM each
// listing render in the Marketing tab (ListingsSocial below). Both read
// the same ListingsView — the page fetches it once.

const STATUS_BADGES: Record<
  ListingStatus,
  { label: string; variant: "outline" | "default" | "secondary" }
> = {
  PLANNED: { label: "Planned", variant: "outline" },
  ACTIVE: { label: "Active", variant: "default" },
  ENDED: { label: "Ended", variant: "secondary" },
};

export function ListingsCard({
  view,
  marketplaces,
  defaultCurrency,
  zone,
}: {
  view: ListingsView;
  marketplaces: MarketplaceOption[];
  defaultCurrency: string;
  zone: string | null;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Listings & draft packages</CardTitle>
        <CardDescription>
          One Item can be offered on several marketplaces at once. Each
          listing&rsquo;s package — title, description from this
          item&rsquo;s record, price, photos sized to the marketplace —
          copies in one action. Activating a listing on an international
          marketplace needs this item&rsquo;s SKBCB certificate when it is
          flagged 50+ years. The social posts promoting each listing are in
          the Marketing tab.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {view.listings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No listings recorded yet — add the first offer below.
          </p>
        ) : null}

        {view.listings.map((listing) => {
          const badge = STATUS_BADGES[listing.status];
          return (
            <div
              key={listing.id}
              className="flex flex-col gap-3 rounded-lg border border-border p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    {listing.marketplace.name}
                  </span>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                  <Badge variant="secondary">
                    {listing.marketplace.region === "DOMESTIC"
                      ? "Domestic"
                      : "International"}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    recorded {formatDate(listing.createdAt)} · fee{" "}
                    {listing.marketplace.feePercent}%
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {listing.status === "PLANNED" ? (
                    <>
                      <ListingStatusButton
                        listingId={listing.id}
                        to="ACTIVE"
                        label="Mark active"
                      />
                      <ListingStatusButton
                        listingId={listing.id}
                        to="ENDED"
                        label="Discard"
                      />
                    </>
                  ) : listing.status === "ACTIVE" ? (
                    <ListingStatusButton
                      listingId={listing.id}
                      to="ENDED"
                      label="Mark ended"
                    />
                  ) : null}
                </div>
              </div>

              {/* The intended price with the floor beside it. */}
              <div className="flex flex-col gap-1">
                <span className="text-sm">
                  <span className="font-medium">Price:</span>{" "}
                  {formatMoney(listing.price, listing.currency)}
                  {listing.floor ? (
                    <>
                      {" "}
                      <span className="text-muted-foreground">·</span>{" "}
                      <span className="font-medium">Price Floor:</span>{" "}
                      {formatMoney(listing.floor.floorPrice, view.fx.currency)}{" "}
                      <span className="text-sm font-normal text-muted-foreground">
                        ({formatIdr(listing.floor.floorIdr)}
                        {listing.floor.includesShipping && listing.floor.viaForwarder
                          ? ` — via ${listing.floor.viaForwarder}, shipping to ${zone} included`
                          : ""}
                        )
                      </span>
                    </>
                  ) : null}
                </span>
                {listing.floorNote ? (
                  <span className="text-xs text-muted-foreground">
                    {listing.floorNote}
                  </span>
                ) : null}
                {listing.priceBelowFloorBy ? (
                  <span className="text-sm font-medium text-red-600 dark:text-red-400">
                    Below your Price Floor by{" "}
                    {formatMoney(
                      listing.priceBelowFloorBy.amount,
                      listing.priceBelowFloorBy.currency
                    )}
                  </span>
                ) : null}
              </div>

              {listing.draft ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Title
                    </span>
                    <p className="rounded-lg border border-border p-2.5 text-sm">
                      {listing.draft.title}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Description
                    </span>
                    <pre className="whitespace-pre-wrap rounded-lg border border-border p-2.5 font-sans text-sm">
                      {listing.draft.description}
                    </pre>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Photos ({listing.draft.photoUrls.length}) — click to
                      download the sized bundle
                    </span>
                    <ul className="flex flex-wrap gap-2">
                      {listing.draft.photoUrls.map((url, index) => (
                        <li key={index}>
                          {url ? (
                            <a
                              href={attachmentUrl(url)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center rounded-lg border border-input px-2.5 text-sm underline-offset-2 hover:underline"
                            >
                              Photo {index + 1}
                            </a>
                          ) : (
                            <span className="inline-flex h-8 items-center rounded-lg border border-dashed border-border px-2.5 text-sm text-muted-foreground">
                              Photo {index + 1} — needs Cloudinary configured
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <CopyPackageButton text={listing.draft.packageText} />
                    {/* The PC-side posting kit: text + photos as one ZIP. */}
                    <Button
                      variant="outline"
                      size="sm"
                      render={
                        <a
                          href={`/family/items/${view.item.id}/listing-kit?listingId=${listing.id}`}
                        />
                      }
                    >
                      Download kit
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  This listing has ended — its package is no longer needed;
                  relisting is a new listing.
                </p>
              )}
            </div>
          );
        })}

        <RecordListingForm
          itemId={view.item.id}
          marketplaces={marketplaces}
          defaultCurrency={defaultCurrency}
        />
      </CardContent>
    </Card>
  );
}

// The social drafts of each listing (ticket 08), gathered in one place for
// the Marketing tab: caption, story, and post per non-ended listing, each
// copied in one action. What was actually posted is logged beside them.
export function ListingsSocial({ view }: { view: ListingsView }) {
  const withSocial = view.listings.filter(
    (listing) => listing.social !== null
  );

  if (withSocial.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Record a listing first — its social drafts are generated from the
        listing&rsquo;s own offer.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {withSocial.map((listing) => (
        <div key={listing.id} className="flex flex-col gap-2">
          <span className="text-sm font-semibold">
            {listing.marketplace.name}{" "}
            <span className="font-normal text-muted-foreground">
              · {formatMoney(listing.price, listing.currency)}
            </span>
          </span>
          <SocialDraftsSection social={listing.social!} />
        </div>
      ))}
    </div>
  );
}

// The social drafts of one listing: caption, story, and post, each shown
// as it will paste and copied in one action — text plus photo links in a
// single block.
function SocialDraftsSection({ social }: { social: SocialDrafts }) {
  const drafts = [
    { label: "Instagram caption", draft: social.instagramCaption },
    { label: "Instagram story text", draft: social.instagramStory },
    { label: "Facebook post", draft: social.facebookPost },
  ];

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Social drafts
        </span>
        <span className="text-xs text-muted-foreground">
          Each copy includes the text plus the listing&rsquo;s photo links
          (display size). Log what you posted below.
        </span>
      </div>
      {drafts.map(({ label, draft }) => (
        <div key={label} className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">{label}</span>
            <CopyPackageButton
              text={draft.copyText}
              label={`Copy ${label.toLowerCase()}`}
            />
          </div>
          <pre className="whitespace-pre-wrap rounded-lg border border-border bg-background p-2.5 font-sans text-sm">
            {draft.text}
          </pre>
        </div>
      ))}
    </div>
  );
}
