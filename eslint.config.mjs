import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import moneyRule from "./eslint.money-rule.cjs";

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
    // Node tooling, not app code: CommonJS scripts and the Prisma CLI config.
    "scripts/**",
    "prisma.config.ts",
  ]),
  // Money-arithmetic guard (T-2.3.6) — shared with the T-2.3.6 smoke test.
  moneyRule.moneyGuardConfig,
]);

export default eslintConfig;
