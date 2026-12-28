import js from "@eslint/js";
import next from "@next/eslint-plugin-next";
import prettier from "eslint-config-prettier/flat";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/dist/",
    "**/.next/",
    "**/next-env.d.ts",
    "**/playwright-report/",
    "**/test-results/",
    "packages/database/src/generated/",
  ]),
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      // console output bypasses the structured logger.
      "no-console": "error",
    },
  },
  {
    files: ["**/*.{js,mjs}"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["apps/web/public/service-worker.js"],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [
      next.configs["core-web-vitals"],
      reactHooks.configs.flat.recommended,
      jsxA11y.configs.strict,
    ],
    settings: { next: { rootDir: "apps/web" } },
    languageOptions: { globals: globals.browser },
    rules: {
      // The browser bundle must never contain server code or credentials.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@przepisy/database", "@przepisy/api", "@prisma/*", "openai"],
              message: "Server-only code. The frontend talks to the API over HTTP.",
            },
          ],
        },
      ],
    },
  },
  prettier,
);
