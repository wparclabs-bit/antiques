import { prisma } from "@/lib/db";

// The backup's report channel (Phase 2 PR 13): each backup run POSTs its
// manifest here with the cron secret, so the platform-side health endpoint
// and the staleness watch read platform-side truth. The PC's backups/
// folder remains the PC-side truth. The purge keeps the last 14 reports in
// the same transaction as the insert.
export async function POST(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization") ?? "";
  if (!expected || provided !== `Bearer ${expected}`) {
    return new Response("Unauthorized.", { status: 401 });
  }

  let parsed: { databaseSqlSha256?: unknown };
  try {
    parsed = (await request.json()) as { databaseSqlSha256?: unknown };
  } catch {
    return new Response("The report must be JSON.", { status: 400 });
  }
  if (typeof parsed.databaseSqlSha256 !== "string") {
    return new Response("The report must carry databaseSqlSha256.", { status: 400 });
  }
  const manifest = parsed as { databaseSqlSha256: string };

  await prisma.$transaction(async (tx) => {
    await tx.backupReport.create({
      data: {
        manifest: manifest as object,
        sha256: manifest.databaseSqlSha256,
      },
    });
    // Keep the last 14; the overflow is purged in the same transaction.
    const keep = await tx.backupReport.findMany({
      orderBy: { receivedAt: "desc" },
      take: 14,
      select: { id: true },
    });
    await tx.backupReport.deleteMany({
      where: { id: { notIn: keep.map((row) => row.id) } },
    });
  });

  return Response.json({ ok: true }, { status: 201 });
}
