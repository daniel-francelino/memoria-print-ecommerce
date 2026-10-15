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

/**
 * Design system (docs/design-system.md): colours come from the tokens of `styles.css`, never from
 * a hex value or from the default palette of Tailwind (nor pure black or white).
 */
const colourSelectors = [
  ["Literal", "value"],
  ["TemplateElement", "value.raw"],
].flatMap(([node, prop]) => [
  {
    selector: `${node}[${prop}=/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]`,
    message: "Use a colour token from styles.css instead of a hex value.",
  },
  {
    selector: String.raw`${node}[${prop}=/-\[#[0-9a-fA-F]{3,8}\]/]`,
    message: "Use a colour token from styles.css instead of an arbitrary hex value.",
  },
  {
    selector: String.raw`${node}[${prop}=/\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|decoration)-(?:white|black|(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3})\b/]`,
    message:
      "Use the palette of the brand (areia, tinta, terracota…) or a semantic token, not pure black/white or the default Tailwind palette.",
  },
]);

/**
 * Types (docs/auditoria-tipagem-contratos.md): `x as unknown as T` silences the compiler instead
 * of checking the value. New code validates with zod (`parseOutput`) or types the source. The
 * files below still have some; the list can only shrink.
 */
const asUnknownAs = {
  selector: 'TSAsExpression > TSAsExpression.expression[typeAnnotation.type="TSUnknownKeyword"]',
  message:
    "Do not cast through `unknown`: type the source or validate the value with zod (parseOutput).",
};
const legacyAsUnknownAs = [
  "src/components/erp/catalog/category-attributes-field.tsx",
  "src/components/pdv/sell/pos-scanner.tsx",
  "src/components/site/render/blocks.tsx",
  "src/lib/cms/publishing/render.functions.ts",
  "src/lib/erp/catalog/catalog-writes.ts",
  "src/lib/erp/catalog/categories.functions.ts",
  "src/lib/erp/catalog/collections.functions.ts",
  "src/lib/erp/catalog/media-links.functions.ts",
  "src/lib/erp/catalog/variants.functions.ts",
  "src/lib/erp/costs/costs.functions.ts",
  "src/lib/erp/fairs/fairs.functions.ts",
  "src/lib/erp/orders/art.functions.ts",
  "src/lib/erp/orders/chat.functions.ts",
  "src/lib/erp/orders/order-library.functions.ts",
  "src/lib/erp/orders/order-pdf.ts",
  "src/lib/erp/sales/sales.functions.ts",
  "src/lib/shared/content/blocks.ts",
  "src/lib/shared/content/richtext.ts",
  "src/lib/shared/supabase/types.ts",
];
const legacyTsx = legacyAsUnknownAs.filter((file) => file.endsWith(".tsx"));
const legacyTs = legacyAsUnknownAs.filter((file) => file.endsWith(".ts"));
const colourExempt = [
  "src/components/shared/ui/color-field.tsx",
  "src/components/shared/ui/chart.tsx",
];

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
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
    },
  },
  // Colours (design system) and `as unknown as` (types), see the constants above.
  {
    files: ["src/**/*.tsx"],
    ignores: [...colourExempt, ...legacyTsx],
    rules: { "no-restricted-syntax": ["error", ...colourSelectors, asUnknownAs] },
  },
  {
    files: legacyTsx,
    rules: { "no-restricted-syntax": ["error", ...colourSelectors] },
  },
  {
    files: colourExempt,
    rules: { "no-restricted-syntax": ["error", asUnknownAs] },
  },
  {
    files: ["src/**/*.ts"],
    ignores: [...legacyTs, "src/routeTree.gen.ts"],
    rules: { "no-restricted-syntax": ["error", asUnknownAs] },
  },
  // Boundaries between the spaces. The point of sale builds on the ERP (one way only).
  boundary("erp", ["pdv", "cms", "site"]),
  boundary("pdv", ["cms", "site"]),
  boundary("cms", ["erp", "pdv", "site"]),
  boundary("site", ["erp", "pdv", "cms"]),
  boundary("shared", ["erp", "pdv", "cms", "site"]),
  eslintPluginPrettier,
);
