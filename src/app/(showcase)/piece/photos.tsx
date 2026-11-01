"use client";

import { useState } from "react";

// The piece page's photo viewer: the lead photo big, the rest as thumbnails
// that swap into the big frame on click. Plain state — no lightbox, no
// swiping, just what a buyer needs to study a piece. Thumbnails use the
// small (600px) variant; the main frame keeps the large one.
export function PiecePhotos({
  photos,
  name,
  photosLabel,
}: {
  photos: { url: string; small: string; width: number; height: number }[];
  name: string;
  photosLabel: string;
}) {
  const [active, setActive] = useState(0);

  if (photos.length === 0) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#f6f5f2] md:aspect-[16/9] dark:border-white/15 dark:bg-[#1c1c19]">
        <span className="px-6 text-center text-sm text-black/40 dark:text-white/40">
          {name}
        </span>
      </div>
    );
  }

  const main = photos[Math.min(active, photos.length - 1)]!;
  // Portrait photos (tall frames, cabinets, mirrors — most of the catalog)
  // show at their natural shape, capped to the viewport; landscape keeps the
  // wide editorial frame. Neither crops away the piece.
  const isPortrait = main.height > main.width;

  return (
    <div className="flex flex-col gap-3">
      <div
        className={`flex justify-center overflow-hidden rounded-lg border border-black/10 bg-[#f6f5f2] dark:border-white/15 dark:bg-[#1c1c19] ${
          isPortrait ? "" : "aspect-[16/9]"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already */}
        <img
          src={main.url}
          alt={name}
          className={
            isPortrait
              ? "h-[70vh] w-auto max-w-full object-contain"
              : "h-auto max-h-[70vh] w-full object-cover"
          }
        />
      </div>
      {photos.length > 1 ? (
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-5 md:grid-cols-6">
          {photos.map((photo, index) => (
            <button
              key={photo.url}
              type="button"
              onClick={() => setActive(index)}
              aria-label={`${name} — ${photosLabel} ${index + 1}`}
              aria-pressed={index === active}
              className={`aspect-square cursor-pointer overflow-hidden rounded-lg border-2 transition-opacity ${
                index === active
                  ? "border-[#ffdb00]"
                  : "border-black/10 opacity-80 hover:opacity-100 dark:border-white/15"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary serves f_auto/q_auto variants already */}
              <img
                src={photo.small}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
