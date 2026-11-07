import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local agent tooling — not project code.
    ".claude/**",
    // Generated dynamic-workflow artifacts (drafts and run journals) —
    // harness output, rewritten every session, not project code.
    ".zcode/**",
  ]),
  {
    // Vendored react-bits components (MIT) — their ref-in-render pattern
    // predates the strict react-hooks/refs rule; used as shipped, lint
    // rules that assume hand-written app code stay off for exactly these
    // two files (repo convention: vendored components are lint-exempt).
    files: ["src/components/AccordionGallery.tsx", "src/components/SideRays.tsx", "src/components/Masonry.tsx", "src/components/ScrollStack.tsx"],
    rules: {
      "react-hooks/refs": "off",
      "@next/next/no-img-element": "off",
      // react-bits ships render-path measurement/effect patterns (GSAP
      // reads, ref-driven state) that the React-Compiler-era hooks rules
      // reject; vendored = used as shipped, so these stay off for exactly
      // the vendored files (same exemption, newer rules — 2026-11-07).
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/preserve-manual-memoization": "off",
    },
  },
]);

export default eslintConfig;
