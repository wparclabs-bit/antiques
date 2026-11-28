import "dotenv/config";
import { prisma } from "../src/lib/db";

async function main() {
  const item = await prisma.item.findFirst({
    where: { OR: [{ name: { contains: "Meja Kopi Bulat" } }, { nameAlt: { contains: "Meja Kopi Bulat" } }] },
    select: { name: true, nameAlt: true, category: true, attributes: true },
  });
  console.log(JSON.stringify(item, null, 1));
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
