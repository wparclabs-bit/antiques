import { headers } from "next/headers";

// The absolute address of a piece's public page, for WhatsApp messages
// (data-out ticket 02): the slug is the canonical address, the id covers
// pieces that somehow lost theirs. Thin — the message builders stay pure
// and take the finished URL; only this helper touches request headers.

export function pieceHref(slug: string | null, id: string): string {
  return `/piece/${slug ?? id}`;
}

export async function showcaseOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function absolutePieceUrl(slug: string | null, id: string): Promise<string> {
  return `${await showcaseOrigin()}${pieceHref(slug, id)}`;
}
