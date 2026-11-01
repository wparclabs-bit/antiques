"use client";

import { useEffect, useState } from "react";
import AccordionGallery from "@/components/AccordionGallery";

// The "Top picks" display (Owner's 2026-11-01 choice): an accordion gallery
// — tall panels of the highlighted pieces, white titles on the cards.
// First click expands a panel; clicking the expanded panel opens the piece.
// Horizontal row on desktop, vertical stack on phones; only the viewport's
// own orientation mounts.
export function TopPicksAccordion({
  picks,
}: {
  picks: Array<{ slug: string; name: string; image: string }>;
}) {
  const isDesktop = useIsDesktop();

  if (picks.length === 0) return null;

  return (
    <AccordionGallery
      items={picks.map((pick) => ({
        image: pick.image,
        label: pick.name,
        alt: pick.name,
        link: `/piece/${pick.slug}`,
      }))}
      orientation={isDesktop ? "horizontal" : "vertical"}
      height={isDesktop ? 460 : 400}
      trigger="click"
      textColor="#ffffff"
      showLabels
    />
  );
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return isDesktop;
}
