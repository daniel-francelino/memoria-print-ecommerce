import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

const serverOnly = {
  name: "server-only",
  message:
    "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
};

const KINDS = ["components", "lib", "hooks"];

/** The site has no content of its own: it comes from the CMS (docs/site-sem-fallback-estatico.md). */
const noSiteContentInCode = {
  group: ["@/assets/site/**", "@/data/site/**", "@/lib/site/i18n/**"],
  message:
    "The public site takes its content from the CMS: images, texts and prints do not live in the code.",
};

/**
 * The spaces of the project (docs/project-structure.md): inside `components`, `lib` and `hooks`
 * each space has its own folder, and may only import from `shared` and from the spaces it builds
 * on. The routes import from all of them.
 */
const boundary = (space, forbidden) => ({
  files: KINDS.map((kind) => `src/${kind}/${space}/**/*.{ts,tsx}`),
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: [serverOnly],
        patterns: [
          noSiteContentInCode,
          {
            group: forbidden.flatMap((other) => KINDS.map((kind) => `@/${kind}/${other}/**`)),
            message: `\`${space}\` cannot import from ${forbidden.join(" or ")}: move what is shared into \`shared\`.`,
          },
        ],
      },
    ],
  },
});

export default tseslint.config(
  { ignores: ["dist", ".output", ".vinxi"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
          patterns: [noSiteContentInCode],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  // Boundaries between the spaces. The point of sale builds on the ERP (one way only).
  boundary("erp", ["pdv", "cms", "site"]),
  boundary("pdv", ["cms", "site"]),
  boundary("cms", ["erp", "pdv", "site"]),
  boundary("site", ["erp", "pdv", "cms"]),
  boundary("shared", ["erp", "pdv", "cms", "site"]),
  eslintPluginPrettier,
);
