"use client";

import { useEffect, useRef, useState } from "react";
import AccordionGallery from "@/components/AccordionGallery";

// The "Top picks" display (Owner's 2026-11-01 choice): an accordion gallery
// — tall panels of the highlighted pieces, white titles on the cards.
// Desktop: hover expands a panel, single click opens the piece.
// Mobile (touch): ONE tap showcases (expands) the panel — a DOUBLE tap
// within 400ms opens the detail. The capture-phase interceptor below
// cancels the first tap's navigation so the panel can present itself.
export function TopPicksAccordion({
  picks,
}: {
  picks: Array<{ slug: string; name: string; image: string }>;
}) {
  const isTouch = useIsTouch();
  const isDesktop = useIsDesktop();

  if (picks.length === 0) return null;

  return (
    <AccordionGalleryTouchGate isTouch={isTouch && !isDesktop}>
      <AccordionGallery
        items={picks.map((pick) => ({
          image: pick.image,
          label: pick.name,
          alt: pick.name,
          link: `/piece/${pick.slug}`,
        }))}
        orientation={isDesktop ? "horizontal" : "vertical"}
        height={isDesktop ? 460 : 400}
        trigger="hover"
        textColor="#ffffff"
        showLabels
      />
    </AccordionGalleryTouchGate>
  );
}

// Cancels the first tap's navigation on touch devices so the panel can
// showcase itself; a second tap on the same panel within 400ms passes
// through and the <a> opens the detail page.
function AccordionGalleryTouchGate({
  isTouch,
  children,
}: {
  isTouch: boolean;
  children: React.ReactNode;
}) {
  const galleryRef = useRef<HTMLDivElement>(null);
  const lastTap = useRef<{ index: number; time: number } | null>(null);

  return (
    <div
      ref={galleryRef}
      className="touch-manipulation"
      onClickCapture={(event) => {
        if (!isTouch) return;
        const anchor = (event.target as HTMLElement).closest("a");
        if (!anchor || !galleryRef.current) return;
        const panels = Array.from(galleryRef.current.querySelectorAll("a"));
        const index = panels.indexOf(anchor);
        if (index === -1) return;

        const now = Date.now();
        const previous = lastTap.current;
        const isDoubleTap =
          previous !== null &&
          previous.index === index &&
          now - previous.time < 400;

        if (isDoubleTap) {
          lastTap.current = null; // pass through — open the detail page
          return;
        }
        event.preventDefault(); // first tap — showcase only
        lastTap.current = { index, time: now };
      }}
    >
      {children}
    </div>
  );
}

function useIsTouch() {
  const [isTouch, setIsTouch] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const update = () => setIsTouch(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return isTouch;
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
