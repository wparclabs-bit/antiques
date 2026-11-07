import { getShowcaseLanding } from "@/lib/showcase/service";
import { getRequestId } from "@/lib/request-id";

// The public landing payload (file 15 §3.1): no token, no finance data —
// the projection IS public-items.ts. Cached at the CDN exactly like the
// page it mirrors; cockpit mutations revalidate the same showcase tag.

export async function GET() {
  const requestId = await getRequestId();
  const landing = await getShowcaseLanding();

  return new Response(JSON.stringify(landing), {
    status: 200,
    headers: {
      "content-type": "application/json",
      // Same window as the page's showcase-tag cache (file 06/00 §1).
      "cache-control": "s-maxage=60, stale-while-revalidate=300",
      "x-request-id": requestId,
    },
  });
}
