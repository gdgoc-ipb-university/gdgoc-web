import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Also catch re-exports, type imports, require and lazy imports (including template literals).
const direct = String.raw`/(^|\/)convex\/(react|browser)(\/|$)|(^|\/)_generated\/api(\.[cm]?[jt]s)?$/`;
const loads = ":matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression, CallExpression[callee.name='require'], TSImportType)";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/{app,components}/**/*.{js,jsx,ts,tsx,mjs,mts}"],
    ignores: ["**/*.test.*"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: `${loads} :matches(Literal[value=${direct}], TemplateElement[value.raw=${direct}])`,
        message: "Use @/lib/backend for backend hooks, reads and function references.",
      }],
    },
  },
  globalIgnores([".next/**", "out/**", "next-env.d.ts", "qa/**", "convex/_generated/**"]),
]);
