import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import oxlint from "eslint-plugin-oxlint";

// Lint like the app (docs/decisions/LINT.md): oxlint (.oxlintrc.json) runs
// first and covers the Next.js, React (incl. React Compiler), a11y, import
// and TypeScript rules. eslint-plugin-oxlint switches those off here, so
// ESLint only runs what oxlint can't, and each finding shows once.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...oxlint.buildFromOxlintConfigFile("./.oxlintrc.json"),
  // Disable comments now mostly serve oxlint, so ESLint would call them unused.
  { linterOptions: { reportUnusedDisableDirectives: "off" } },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "test-results/**",
    "playwright-report/**",
    ".lighthouseci/**",
  ]),
]);

export default eslintConfig;
