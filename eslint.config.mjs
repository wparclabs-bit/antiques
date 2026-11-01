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
  ]),
  {
    // Vendored react-bits components (MIT) — their ref-in-render pattern
    // predates the strict react-hooks/refs rule; used as shipped.
    files: [
      "src/components/CircularCarousel.tsx",
      "src/components/DepthCarousel.tsx",
    ],
    rules: { "react-hooks/refs": "off" },
  },
]);

export default eslintConfig;
