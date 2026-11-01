"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CircularCarousel from "@/components/CircularCarousel";
import DepthCarousel from "@/components/DepthCarousel";

// The "Top picks" display (Owner's 2026-11-01 idea): a 3D ring of cards on
// desktop (drag it, or let it drift), a swipeable depth stack on phones.
// Both navigate to the piece page on tap. Only the viewport's own carousel
// mounts, so the hidden one never burns battery.
export function TopPicksCarousel({
  picks,
}: {
  picks: Array<{ slug: string; name: string; image: string }>;
}) {
  const router = useRouter();
  const isDesktop = useIsDesktop();

  const open = useCallback(
    (index: number) => {
      const pick = picks[index];
      if (pick) router.push(`/piece/${pick.slug}`);
    },
    [picks, router]
  );

  if (picks.length === 0) return null;

  if (!isDesktop) {
    return <DepthStack picks={picks} open={open} />;
  }

  return (
    <div className="h-[500px]">
      <CircularCarousel
        items={picks.map((pick) => ({
          src: pick.image,
          alt: pick.name,
          title: pick.name,
        }))}
        onItemClick={(_item, index) => open(index)}
        preset="panorama"
        autoplay="drift"
        draggable
      />
    </div>
  );
}

// The phone stack: the DepthCarousel's public onChange fires whenever the
// focused card changes — including mid-swipe. The pointer tracker below
// keeps navigation to genuine taps: a focus change while the finger has
// stayed still is a tap on a card; a focus change after movement is a
// swipe and is ignored.
function DepthStack({
  picks,
  open,
}: {
  picks: Array<{ slug: string; name: string; image: string }>;
  open: (index: number) => void;
}) {
  const down = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  return (
    <div
      className="h-[440px] touch-pan-y"
      onPointerDown={(event) => {
        down.current = { x: event.clientX, y: event.clientY, moved: false };
      }}
      onPointerMove={(event) => {
        const start = down.current;
        if (!start) return;
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) {
          start.moved = true;
        }
      }}
      onPointerUp={() => {
        down.current = null;
      }}
      onPointerCancel={() => {
        down.current = null;
      }}
    >
      <DepthCarousel
        items={picks.map((pick) => ({ image: pick.image, alt: pick.name }))}
        onChange={(index) => {
          if (down.current && !down.current.moved) {
            open(index);
          }
          down.current = null;
        }}
        cardWidth={230}
        cardHeight={300}
        loop
        showControls
        className="h-full"
      />
    </div>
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
