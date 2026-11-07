import { getSessionUser } from "@/lib/auth/session";
import { buildCategoryKit, KitTooLargeError, type ZipDownload } from "@/lib/export/kit";
import { isKnownCategory } from "@/lib/catalog/display";

// The category × marketplace bundle download behind the Export page.
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return new Response("Sign in first.", { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const category = params.get("category") ?? "";
  const marketplaceId = params.get("marketplaceId") ?? "";
  if (!isKnownCategory(category) || !marketplaceId) {
    return new Response("Pick a category and a marketplace.", { status: 400 });
  }

  let kit: ZipDownload | null;
  try {
    kit = await buildCategoryKit(category, marketplaceId);
  } catch (error) {
    if (error instanceof KitTooLargeError) {
      return new Response(error.message, { status: 400 });
    }
    throw error;
  }
  if (!kit) {
    return new Response("Marketplace not found.", { status: 404 });
  }

  return new Response(new Uint8Array(kit.bytes), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${kit.filename}"`,
    },
  });
}
