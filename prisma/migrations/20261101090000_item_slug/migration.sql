-- The item's Showcase address, derived from its main name. Unique index;
-- many rows may hold NULL while slugs are pending backfill (Postgres allows
-- any number of NULLs in a unique index).
ALTER TABLE "Item" ADD COLUMN "slug" TEXT;
CREATE UNIQUE INDEX "Item_slug_key" ON "Item"("slug");
