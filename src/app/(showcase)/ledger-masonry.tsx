"use client";

import { useEffect, useState } from "react";
import Masonry from "@/components/Masonry";

// The ledger's Masonry needs 4 columns on desktop and 2 on phones (the
// component's own auto-sizing yields 1 on a phone). A tiny client wrapper
// picks the column count by viewport; the items arrive serializable.
export function LedgerMasonry({
  items,
}: {
  items: React.ComponentProps<typeof Masonry>["items"];
}) {
  const [columns, setColumns] = useState(4);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const apply = () => setColumns(query.matches ? 2 : 4);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return (
    <Masonry
      items={items}
      columns={columns}
      columnWidth={280}
      gap={8}
      animateFrom="bottom"
      blurToFocus
      revealOnScroll
      hoverEffect="zoom"
      captions="always"
      lightbox={false}
    />
  );
}
