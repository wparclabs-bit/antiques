import { getSessionUser } from "@/lib/auth/session";
import { buildItemPhotosZip } from "@/lib/export/kit";

// The per-item photos download behind the item page's "Download photos
// (ZIP)" button (data-out ticket 01). Same shape as the listing-kit route:
// the zip-building logic lives in lib/export where the seam tests cover it.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return new Response("Sign in first.", { status: 401 });
  }

  const { id } = await params;
  const kit = await buildItemPhotosZip(id);
  if (!kit) {
    return new Response(
      "No photos to export — the piece is unknown, still a draft, or has no photos.",
      { status: 404 }
    );
  }

  return new Response(new Uint8Array(kit.bytes), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${kit.filename}"`,
    },
  });
}
