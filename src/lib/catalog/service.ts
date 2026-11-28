import { ForbiddenError } from "@/lib/auth/errors";
import { prisma } from "@/lib/db";
import { photoVariantUrl, signedCertificateUrl } from "@/lib/photos/cloudinary";
import type { ItemCategory, ItemState } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth/session";

// The use-case layer under both adapters (Phase 3, PR 3.2 — file 15 §2).
// The cockpit actions delegate with a USER principal; the v1 routes with a
// TOKEN principal. Scope enforcement and finance stripping apply to tokens
// only — the cockpit's behavior is byte-identical to before.

export type ApiTokenRow = { id: string; name: string; scopes: string[] };

export type Principal =
  | { kind: "user"; user: SessionUser }
  | { kind: "token"; row: ApiTokenRow };

export type ItemFilters = {
  q?: string;
  category?: ItemCategory;
  state?: ItemState;
  fiftyYearsOld?: boolean;
  view?: "catalog" | "inventory";
};

export type ItemListItem = {
  id: string;
  name: string;
  category: ItemCategory;
  state: ItemState;
  fiftyYearsOld: boolean;
  photoCount: number;
  thumbnailUrl: string | null;
  costBasisIdr: number | null;
  slug: string | null;
  provenance: string | null;
  sale: { price: number; currency: string; marketplaceName: string } | null;
  _omitted?: string[];
};

export type ItemDetail = {
  id: string;
  name: string;
  nameAlt: string | null;
  category: ItemCategory;
  state: ItemState;
  fiftyYearsOld: boolean;
  // The Showcase address (04's Item schema carries it; the detail DTO now
  // does too, so the write endpoints' responses can hand back the link).
  slug: string | null;
  conditionNotes: string | null;
  provenance: string | null;
  provenanceAlt: string | null;
  costBasisIdr: number | null;
  attributes: Record<string, string | number>;
  photos: { id: string; url: string | null; position: number }[];
  skbcb: {
    certificateNumber: string | null;
    hasScan: boolean;
    scanUrl: string | null;
  };
  createdAt: Date;
  updatedAt: Date;
  _omitted?: string[];
};

export type ItemListItemPage = {
  data: ItemListItem[];
  meta: { limit: number; hasMore: boolean; nextCursor: string | null };
};

function itemAttributes(item: { attributes: Prisma.JsonValue }) {
  return (item.attributes ?? {}) as Record<string, string | number>;
}

// Tokens must hold catalog:read for ANY read. USER principals are the
// cockpit — signing in is the gate there (ADR-0003).
function assertCatalogRead(principal: Principal): void {
  if (principal.kind === "user") return;
  if (!principal.row.scopes.includes("catalog:read")) {
    throw new ForbiddenError("This token lacks the catalog:read scope.");
  }
}

// Finance stripping (file 03 §3): a token without finance:read gets the
// money fields OMITTED (undefined → dropped in JSON) plus the _omitted
// marker, deterministically. USER principals are the family — no stripping.
/* eslint-disable @typescript-eslint/no-unused-vars */
function applyFinance<T extends { costBasisIdr?: number | null; sale?: unknown; _omitted?: string[] }>(
  row: T,
  principal: Principal
): T {
  if (principal.kind === "user") return row;
  if (principal.row.scopes.includes("finance:read")) return row;
  // Destructure-and-drop: the underscore names are intentionally unused.
  const { costBasisIdr: _cost, sale: _sale, ...rest } = row as Partial<typeof row> & Record<string, unknown>;
  return { ...rest, _omitted: ["finance"] } as T;
}
/* eslint-enable @typescript-eslint/no-unused-vars */

// Cursor pagination on (sortField, id) tuples — opaque base64url cursors,
// no OFFSET, and never an aggregate query (the ETag derives from the
// returned page, file 03 §10).
const SORT_FIELDS = ["updatedAt", "createdAt", "name"] as const;

function parseSort(sort: string | undefined): {
  field: (typeof SORT_FIELDS)[number];
  dir: "asc" | "desc";
} {
  const [rawField, rawDir] = (sort ?? "updatedAt:desc").split(":");
  const field = (SORT_FIELDS as readonly string[]).includes(rawField)
    ? (rawField as (typeof SORT_FIELDS)[number])
    : "updatedAt";
  const dir = rawDir === "asc" ? "asc" : "desc";
  return { field, dir };
}

function encodeCursor(value: string, id: string): string {
  return Buffer.from(JSON.stringify({ v: value, id }), "utf8").toString(
    "base64url"
  );
}

function decodeCursor(cursor: string): { v: string; id: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof parsed?.v !== "string" || typeof parsed?.id !== "string") return null;
    return parsed as { v: string; id: string };
  } catch {
    return null;
  }
}

export async function listItems(
  principal: Principal,
  query: ItemFilters & {
    limit?: number;
    cursor?: string;
    sort?: string;
  } = {}
): Promise<ItemListItemPage> {
  assertCatalogRead(principal);

  const where: Prisma.ItemWhereInput = {};
  const q = query.q?.trim();
  if (q) {
    // A keyword matches anywhere the family would look for it: the name,
    // the category attributes (brand, material, artist…), condition notes,
    // and provenance.
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { attributes: { string_contains: q } },
      { conditionNotes: { contains: q, mode: "insensitive" } },
      { provenance: { contains: q, mode: "insensitive" } },
    ];
  }
  if (query.category) {
    where.category = query.category;
  }
  if (query.fiftyYearsOld !== undefined) {
    where.fiftyYearsOld = query.fiftyYearsOld;
  }

  const stateFilter: Prisma.EnumItemStateFilter = {};
  if (query.state) {
    stateFilter.equals = query.state;
  }
  if (query.view === "inventory") {
    // Inventory = what the family still owns (one definition, lifecycle.ts).
    stateFilter.notIn = INVENTORY_EXCLUDED_STATES;
  }
  if (stateFilter.equals !== undefined || stateFilter.notIn !== undefined) {
    where.state = stateFilter;
  }

  const { field, dir } = parseSort(query.sort);
  const orderBy = [{ [field]: dir }, { id: dir }] as Prisma.ItemOrderByWithRelationInput[];

  const limit =
    query.limit === undefined ? undefined : Math.min(Math.max(1, query.limit), 100);

  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  if (cursor && limit !== undefined) {
    const comparison = dir === "desc" ? "lt" : "gt";
    const fieldValue =
      field === "updatedAt" || field === "createdAt"
        ? new Date(cursor.v)
        : cursor.v;
    where.OR = [
      ...(where.OR ?? []),
      { [field]: { [comparison]: fieldValue } },
      { [field]: { equals: fieldValue }, id: { [comparison]: cursor.id } },
    ];
  }

  const items = await prisma.item.findMany({
    where,
    orderBy,
    include: {
      _count: { select: { photos: true } },
      photos: { orderBy: { position: "asc" }, take: 1 },
      sale: { include: { marketplace: true } },
    },
    ...(limit !== undefined ? { take: limit + 1 } : {}),
  });

  const hasMore = limit !== undefined && items.length > limit;
  const pageRows = hasMore && limit !== undefined ? items.slice(0, limit) : items;

  const data = pageRows.map((item) =>
    applyFinance(
      {
        id: item.id,
        name: item.name,
        category: item.category,
        state: item.state,
        fiftyYearsOld: item.fiftyYearsOld,
        photoCount: item._count.photos,
        thumbnailUrl: item.photos[0]
          ? photoVariantUrl(item.photos[0], "thumbnail")
          : null,
        costBasisIdr: item.costBasisIdr,
        slug: item.slug,
        provenance: item.provenance,
        sale: item.sale
          ? {
              price: Number(item.sale.price),
              currency: item.sale.currency,
              marketplaceName: item.sale.marketplace.name,
            }
          : null,
      },
      principal
    )
  );

  const lastRow = pageRows[pageRows.length - 1];
  const sortValue =
    lastRow && (field === "updatedAt" || field === "createdAt")
      ? lastRow[field].toISOString()
      : lastRow
        ? String(lastRow[field])
        : "";

  return {
    data,
    meta: {
      limit: limit ?? data.length,
      hasMore,
      nextCursor: hasMore && lastRow ? encodeCursor(sortValue, lastRow.id) : null,
    },
  };
}

// Kept alive for the error-path redaction of older URL forms.
const INVENTORY_EXCLUDED_STATES: ItemState[] = ["SOLD", "SHIPPED"];

export async function getItem(
  principal: Principal,
  id: string
): Promise<ItemDetail | null> {
  assertCatalogRead(principal);
  return itemDetailById(principal, id);
}

// The write flows' DTO builder (Phase 4, PR 4.2): the caller's
// authorization happened at the write seam (catalog:write), so this skips
// the read-scope assertion — but finance stripping still applies to tokens
// without finance:read, exactly as on the reads.
export async function itemDetailById(
  principal: Principal,
  id: string
): Promise<ItemDetail | null> {
  const item = await prisma.item.findUnique({
    where: { id },
    include: { photos: { orderBy: { position: "asc" } } },
  });
  if (!item) return null;

  return applyFinance(
    {
      id: item.id,
      name: item.name,
      nameAlt: item.nameAlt,
      category: item.category,
      state: item.state,
      fiftyYearsOld: item.fiftyYearsOld,
      slug: item.slug,
      conditionNotes: item.conditionNotes,
      provenance: item.provenance,
      provenanceAlt: item.provenanceAlt,
      costBasisIdr: item.costBasisIdr,
      attributes: itemAttributes(item),
      photos: item.photos.map((photo) => ({
        id: photo.id,
        url: photoVariantUrl(photo, "display"),
        position: photo.position,
      })),
      skbcb: {
        certificateNumber: item.skbcbCertificateNumber,
        hasScan: item.skbcbScanPublicId !== null,
        // Phase 5 step 1: scans are signed-delivery — they upload as
        // access_mode=authenticated, so a bare URL never works
        // (.scratch/phase-5/issues/01). The signed ORIGINAL — no
        // transformations, fidelity for a compliance document.
        scanUrl:
          item.skbcbScanPublicId && item.skbcbScanFormat
            ? signedCertificateUrl(
                { publicId: item.skbcbScanPublicId, format: item.skbcbScanFormat }
              )
            : null,
      },
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    },
    principal
  );
}

export type ItemPhotoView = {
  id: string;
  publicId: string;
  format: string;
  width: number;
  height: number;
  position: number;
  url: string | null;
};

export async function listItemPhotos(
  principal: Principal,
  itemId: string
): Promise<ItemPhotoView[] | null> {
  assertCatalogRead(principal);
  return itemPhotosById(principal, itemId);
}

// The write flows' photos builder (Phase 4, PR 4.2) — same authorization
// note as itemDetailById.
export async function itemPhotosById(
  principal: Principal,
  itemId: string
): Promise<ItemPhotoView[] | null> {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: { id: true },
  });
  if (!item) return null;

  const photos = await prisma.photo.findMany({
    where: { itemId },
    orderBy: { position: "asc" },
  });
  return photos.map((photo) => ({
    id: photo.id,
    publicId: photo.publicId,
    format: photo.format,
    width: photo.width,
    height: photo.height,
    position: photo.position,
    url: photoVariantUrl(photo, "display"),
  }));
}
