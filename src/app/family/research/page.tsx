import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ADJUSTER,
  DEAL_MECHANICS,
  DEEP_DIVE_DATE,
  DESTINATIONS,
  FX_RP_PER_USD,
  ID_CHANNELS,
  MARKET_WATCH,
  NEGOTIATION_PLAYBOOK,
  PIECES,
  PIECE_CATEGORIES,
  PRICE_EVIDENCE,
  PRICE_EVIDENCE_DATE,
  PRICE_LEVERS,
  RESEARCH_DATE,
  SELLER_SAFETY,
  SHIP_WORTH_USD_PER_M3,
  TOTALS,
  VENUE_CENSUS,
  VERIFICATION_CHECKLIST,
  shipWorthy,
  type PieceRow,
} from "@/lib/research/sales-data";

// The family's sales research (Owner request, 2026-11-04): prices, channels
// and destinations for the collection, login-gated like the rest of the
// cockpit — this data is the family's negotiation playbook and stays behind
// the session wall. Data lives in lib/research/sales-data.ts; the page
// renders it verbatim. Session read ⇒ render per request.
export const instant = false;

const formatJuta = (n: number): string =>
  Number.isInteger(n) ? `${n}` : n.toFixed(n < 1 ? 2 : 1);
const rangeJuta = ([lo, hi]: [number, number]): string => `${formatJuta(lo)}–${formatJuta(hi)}`;
const rangeUsd = ([lo, hi]: [number, number]): string =>
  `$${lo.toLocaleString("en-US")}–${hi.toLocaleString("en-US")}`;

function PieceTable({ rows }: { rows: PieceRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Piece</th>
            <th className="py-2 pr-3 font-medium">Size</th>
            <th className="py-2 pr-3 text-right font-medium">ID dealer (Rp jt)</th>
            <th className="py-2 pr-3 text-right font-medium">ID ask (Rp jt)</th>
            <th className="py-2 pr-3 text-right font-medium">ID new (Rp jt)</th>
            <th className="py-2 pr-3 text-right font-medium">Abroad sold ($)</th>
            <th className="py-2 pr-3 text-right font-medium">Abroad ask ($)</th>
            <th className="py-2 pr-3 text-right font-medium">Abroad new ($)</th>
            <th className="py-2 font-medium">Ship?</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((piece) => (
            <tr key={piece.name} className="border-b border-border/50 align-top">
              <td className="py-2 pr-3">
                <div className="font-medium">{piece.name}</div>
                <div className="text-xs text-muted-foreground">{piece.nameEn}</div>
              </td>
              <td className="py-2 pr-3 text-xs text-muted-foreground">
                {piece.size}
                <br />
                {piece.material} · {piece.m3} m³
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{rangeJuta(piece.idDealer)}</td>
              <td className="py-2 pr-3 text-right font-medium tabular-nums">{rangeJuta(piece.idAsk)}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{rangeJuta(piece.idNew)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{rangeUsd(piece.abSold)}</td>
              <td className="py-2 pr-3 text-right font-medium tabular-nums">{rangeUsd(piece.abAsk)}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{rangeUsd(piece.abNew)}</td>
              <td className="py-2">
                {shipWorthy(piece) ? (
                  <Badge variant="outline" className="text-emerald-700">
                    Yes
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">
                    No
                  </Badge>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ResearchPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/family/login");
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-8">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Sales research</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Where and for how much to sell the collection — researched {RESEARCH_DATE},
          deep-dived {DEEP_DIVE_DATE} (Bandung stores, deal mechanics, market
          2023–2026). Login-gated: this is the family&apos;s negotiation playbook,
          never public.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>How to read this</CardTitle>
          <CardDescription>
            DEALER = buyout today (≈40–50% of ask) · ASK = private sale / consignment ·
            NEW = Jepara reproduction — the honest floor if a piece turns out recent.
            Two age scenarios per piece: once the walkthrough with mom settles each
            piece&apos;s age, read the ANTIQUE columns for pre-1970 pieces and the NEW
            column for the rest. Abroad prices in USD (FX {FX_RP_PER_USD.toLocaleString("en-US")}); &ldquo;Ship?&rdquo; flags
            pieces worth freighting (value &gt; ${SHIP_WORTH_USD_PER_M3}/m³ — the rest lose
            money shipped).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-border p-4">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              Whole collection — Indonesia
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              Rp {TOTALS.idAsk} jt
            </div>
            <div className="text-xs text-muted-foreground">
              ask total · dealers buying everything: ~Rp {TOTALS.idDealer} jt
            </div>
          </div>
          <div className="rounded-lg border border-border p-4">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              Whole collection — abroad (before freight)
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              ${TOTALS.abAsk.toLocaleString("en-US")}
            </div>
            <div className="text-xs text-muted-foreground">
              ask total · auction/sold level: ~${TOTALS.abSold.toLocaleString("en-US")}
            </div>
          </div>
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Abroad pays a real premium: the auction/sold level runs ≈2–3× the
            Indonesian ask (retail asks run higher still) — but only the
            high-value pieces survive freight. Condition assumed: good heirloom
            (see the adjuster below). Market research, not a formal appraisal.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How dealers deal (deep dive {DEEP_DIVE_DATE})</CardTitle>
          <CardDescription>
            The trade prefers outright buy; consignment is bespoke negotiation.
            Verified with dated sources — full receipts in the deep-dive notes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <table className="w-full text-left text-sm">
            <tbody>
              {DEAL_MECHANICS.map((row) => (
                <tr key={row.label} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium whitespace-nowrap align-top">{row.label}</td>
                  <td className="py-2 text-muted-foreground">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Seller safety — the scam patterns</CardTitle>
          <CardDescription>
            Every heavy lot: payment confirmed in your banking app → video
            walk-around with date → photograph the crew and truck plate.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <table className="w-full text-left text-sm">
            <tbody>
              {SELLER_SAFETY.map((row) => (
                <tr key={row.risk} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium align-top">{row.risk}</td>
                  <td className="py-2 text-muted-foreground">{row.rule}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What moves the price</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-2 pl-5 text-sm">
            {PRICE_LEVERS.map((lever) => (
              <li key={lever.slice(0, 24)}>{lever}</li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {PIECE_CATEGORIES.map((category) => (
        <Card key={category}>
          <CardHeader>
            <CardTitle>{category}</CardTitle>
            <CardDescription>
              {PIECES.filter((piece) => piece.category === category).length} pieces ·
              Rp juta / USD, per the age scenario
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PieceTable rows={PIECES.filter((piece) => piece.category === category)} />
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle>Market watch 2023–2026 (deep dive {DEEP_DIVE_DATE})</CardTitle>
          <CardDescription>
            Dated signals behind the strategy — demand is real but concentrated
            in small collectibles; the dealers&apos; resale hub is down 20–30%.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">When</th>
                  <th className="py-2 pr-3 font-medium">Signal</th>
                  <th className="py-2 font-medium">So what</th>
                </tr>
              </thead>
              <tbody>
                {MARKET_WATCH.map((row) => (
                  <tr key={row.date + row.signal.slice(0, 16)} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums text-muted-foreground">{row.date}</td>
                    <td className="py-2 pr-3">{row.signal}</td>
                    <td className="py-2 text-muted-foreground">{row.soWhat}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Negotiation playbook — the 7 steps</CardTitle>
          <CardDescription>
            The selling sequence the deep dive supports, in order.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {NEGOTIATION_PLAYBOOK.map((step, index) => (
            <div key={step.slice(0, 24)} className="flex gap-3 text-sm">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-xs font-semibold text-primary-foreground">
                {index + 1}
              </span>
              <p>{step}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Venue census — all {VENUE_CENSUS.length} places (deep dive {DEEP_DIVE_DATE})</CardTitle>
          <CardDescription>
            Verified alive 2023–2026; fit = how well the venue suits this
            collection (●●● strong · ●●○ partial · ●○○ marginal). Consignment
            ≈10–25% is the generic norm but unpublished in the antiques trade —
            dealers prefer outright buy. No Bandung antiques auction house
            exists — auctions mean Jakarta. Call before hauling anything.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-2 font-medium">Fit</th>
                  <th className="py-2 pr-3 font-medium">Venue</th>
                  <th className="py-2 pr-3 font-medium">Deal &amp; specialty</th>
                  <th className="py-2 font-medium">Contact</th>
                </tr>
              </thead>
              <tbody>
                {VENUE_CENSUS.map((venue) => (
                  <tr key={venue.name} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-2 whitespace-nowrap tabular-nums" title={`Fit: ${venue.fit}`}>
                      {venue.fit}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-medium">{venue.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {venue.kind} · {venue.area}
                      </div>
                    </td>
                    <td className="py-2 pr-3">
                      <div>{venue.deal}</div>
                      <div className="text-xs text-muted-foreground">{venue.specialty}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground/70">evidence: {venue.evidence}</div>
                    </td>
                    <td className="py-2 text-xs text-muted-foreground">{venue.contact}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Price evidence — real asks (captured {PRICE_EVIDENCE_DATE})</CardTitle>
          <CardDescription>
            {PRICE_EVIDENCE.length} of the 74 dated rows in the deep-dive
            notes — Bandung rows first. Marketplace listing pages hide their
            original dates, so treat these as a captured snapshot; asks run
            high, dealers pay 30–50% under them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Item</th>
                  <th className="py-2 pr-3 font-medium">Where</th>
                  <th className="py-2 pr-3 font-medium">Price</th>
                  <th className="py-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {PRICE_EVIDENCE.map((row) => (
                  <tr key={row.item} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-3 font-medium">{row.item}</td>
                    <td className="py-2 pr-3 text-muted-foreground">{row.where}</td>
                    <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{row.price}</td>
                    <td className="py-2 text-xs text-muted-foreground">{row.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Best channels in Indonesia — ranked</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {ID_CHANNELS.map((channel) => (
            <div key={channel.rank} className="flex gap-3 text-sm">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-xs font-semibold text-primary-foreground">
                {channel.rank}
              </span>
              <div>
                <div className="font-medium">{channel.name}</div>
                <div className="text-xs text-muted-foreground">
                  {channel.type} · {channel.fee} · {channel.bestFor}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Best destination countries — ranked</CardTitle>
          <CardDescription>
            50–100 year pieces miss the 100-year &quot;antique&quot; duty break
            everywhere — assume the buyer eats VAT/tariffs. SKBCB certificate
            required to export (the app tracks it per piece).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Country</th>
                  <th className="py-2 pr-3 font-medium">Price level</th>
                  <th className="py-2 font-medium">Buyer-side friction</th>
                </tr>
              </thead>
              <tbody>
                {DESTINATIONS.map((destination) => (
                  <tr key={destination.country} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-3 tabular-nums">{destination.rank}</td>
                    <td className="py-2 pr-3 font-medium">{destination.country}</td>
                    <td className="py-2 pr-3">{destination.priceLevel}</td>
                    <td className="py-2 text-muted-foreground">{destination.friction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Condition adjuster — for the walkthrough</CardTitle>
        </CardHeader>
        <CardContent>
          <table className="w-full text-left text-sm">
            <tbody>
              {ADJUSTER.map((row) => (
                <tr key={row.finding} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium">{row.finding}</td>
                  <td className="py-2 text-muted-foreground">{row.adjustment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Verification checklist — the Nov-4 claims re-checked</CardTitle>
          <CardDescription>
            Every material claim from the original research, re-tested against
            2025–2026 evidence on {DEEP_DIVE_DATE}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <table className="w-full text-left text-sm">
            <tbody>
              {VERIFICATION_CHECKLIST.map((row) => (
                <tr key={row.claim} className="border-b border-border/50 align-top">
                  <td className="py-2 pr-4 font-medium align-top">{row.claim}</td>
                  <td className="py-2 text-muted-foreground">{row.verdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Method: five research tracks (Bandung places, ID channels, destination
        countries, ID prices, abroad prices), then a three-track deep dive of
        the Bandung scene across 2023–2026 ({DEEP_DIVE_DATE}: venues, deal
        mechanics + prices, trends + verification — every claim cross-checked
        in ≥3 sources where possible). Full sources in
        .scratch/research/antiques-sales-strategy-bandung-abroad.md and
        .scratch/research/bandung-antique-stores-deep-dive-2023-2026.md.
        Per-piece numbers are estimates built on category comparables sized by
        each piece&apos;s own record; the deep dive confirmed them and left them
        unchanged. Not a formal appraisal.
      </p>
    </main>
  );
}
