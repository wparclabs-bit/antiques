-- The Furniture split (Owner's 2026-11-01 decision): four focused categories
-- take the 39 pieces by name pattern; FURNITURE stays a valid (empty)
-- category for genuinely miscellaneous pieces — the Showcase hides it while
-- it holds nothing.
ALTER TYPE "ItemCategory" ADD VALUE 'SEATING';
ALTER TYPE "ItemCategory" ADD VALUE 'TABLES';
ALTER TYPE "ItemCategory" ADD VALUE 'CABINETS_STORAGE';
ALTER TYPE "ItemCategory" ADD VALUE 'DECOR';

UPDATE "Item" SET category = 'TABLES'
  WHERE category = 'FURNITURE' AND (name ILIKE 'meja%' OR name ILIKE 'coffee%');
UPDATE "Item" SET category = 'SEATING'
  WHERE category = 'FURNITURE' AND (name ILIKE 'kursi%' OR name ILIKE 'sofa%');
UPDATE "Item" SET category = 'CABINETS_STORAGE'
  WHERE category = 'FURNITURE' AND (name ILIKE 'lemari%' OR name ILIKE 'peti%');
UPDATE "Item" SET category = 'DECOR'
  WHERE category = 'FURNITURE';
