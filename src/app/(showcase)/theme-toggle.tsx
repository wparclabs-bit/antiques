"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

// Light/dark for the public pages (ticket 07). Light is the default on a
// first visit; the choice persists in localStorage. The matching pre-paint
// script lives in the showcase layout so a dark preference applies before
// the first frame. The cockpit never sees the class — its pages use no
// dark: utilities, so it stays light-only by construction.
const STORAGE_KEY = "showcase_theme";
const CHANGE_EVENT = "showcase-theme-change";

// The truth lives on <html class="dark">, not in React state — the toggle
// subscribes to it like any external store.
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

function getSnapshot(): boolean {
  return document.documentElement.classList.contains("dark");
}

function getServerSnapshot(): boolean {
  return false; // First paint is always light; the init script corrects it.
}

export function ThemeToggle({ onDark }: { onDark?: boolean }) {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Private-mode storage — the choice just won't persist.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className={`flex size-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
        onDark
          ? "border-white/30 text-white/85 hover:text-white"
          : "border-black/15 text-black/70 hover:text-black dark:border-white/20 dark:text-white/70 dark:hover:text-white"
      }`}
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

// Runs before first paint: applies the saved theme with no flash.
export const themeInitScript = `try{if(localStorage.getItem("${STORAGE_KEY}")==="dark"){document.documentElement.classList.add("dark")}}catch(e){}`;
