import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

import importsTogether from "./eslint-local/imports-together.js";
import noLiteralZodEnum from "./eslint-local/no-literal-zod-enum.js";
import noMagicStrings from "./eslint-local/no-magic-strings.js";
import noEmptyJsx from "./eslint-local/no-empty-jsx.js";
import noNestedIf from "./eslint-local/no-nested-if.js";
import noComments from "./eslint-local/no-comments.js";
import noServiceRoleDynamicImport from "./eslint-local/no-service-role-dynamic-import.js";
import { SERVICE_ROLE_SOURCE_PATTERNS } from "./eslint-local/service-role-source.js";

const serverOnly = {
  name: "server-only",
  message:
    "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
};

const KINDS = ["components", "lib", "hooks"];

const serviceRoleAllowed = {
  site: ["src/lib/site/shop/**"],
  erp: ["src/lib/erp/payments/gateway/**", "src/lib/erp/pod/**"],
  shared: ["src/lib/shared/jobs/**", "src/lib/shared/supabase/service.server.test.ts"],
  routes: ["src/routes/api/**"],
};
const serviceRoleModule = {
  group: [
    "@/lib/shared/supabase/service",
    "@/lib/shared/supabase/service.server",
    "**/shared/supabase/service",
    "**/shared/supabase/service.server",
    "**/supabase/service",
    "**/supabase/service.server",
  ],
  message:
    "The service role client may only be imported by lib/site/shop, lib/erp/payments/gateway, lib/erp/pod, lib/shared/jobs and routes/api.",
};
const serviceRoleSourceRules = SERVICE_ROLE_SOURCE_PATTERNS.map((regex) => ({
  regex,
  message: serviceRoleModule.message,
}));

/** The site has no content of its own: it comes from the CMS (docs/espacos/site-sem-fallback-estatico.md). */
const noSiteContentInCode = {
  group: ["@/assets/site/**", "@/data/site/**", "@/lib/site/i18n/**"],
  message:
    "The public site takes its content from the CMS: images, texts and prints do not live in the code.",
};

/**
 * The spaces of the project (docs/padroes/project-structure.md): inside `components`, `lib` and `hooks`
 * each space has its own folder, and may only import from `shared` and from the spaces it builds
 * on. The routes import from all of them.
 */
const boundary = (space, forbidden) => {
  const files = KINDS.map((kind) => `src/${kind}/${space}/**/*.{ts,tsx}`);
  const allowed = serviceRoleAllowed[space] ?? [];
  const restriction = (withServiceRole) => ({
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [serverOnly],
          patterns: [
            noSiteContentInCode,
            ...(withServiceRole ? [serviceRoleModule, ...serviceRoleSourceRules] : []),
            {
              group: forbidden.flatMap((other) => KINDS.map((kind) => `@/${kind}/${other}/**`)),
              message: `\`${space}\` cannot import from ${forbidden.join(" or ")}: move what is shared into \`shared\`.`,
            },
          ],
        },
      ],
    },
  });
  return [
    { files, ignores: allowed, ...restriction(true) },
    ...(allowed.length > 0 ? [{ files: allowed, ...restriction(false) }] : []),
  ];
};

/**
 * Design system (docs/padroes/design-system.md): colours come from the tokens of `styles.css`, never from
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
 * Types (docs/auditorias/auditoria-tipagem-contratos.md): `x as unknown as T` silences the compiler instead
 * of checking the value. New code validates with zod (`parseOutput`) or types the source. The
 * files below still have some; the list can only shrink.
 */
const asUnknownAs = {
  selector: 'TSAsExpression > TSAsExpression.expression[typeAnnotation.type="TSUnknownKeyword"]',
  message:
    "Do not cast through `unknown`: type the source or validate the value with zod (parseOutput).",
};
const legacyAsUnknownAs = [
  "src/components/erp/catalog/category-attributes-field-attribute-card.tsx",
  "src/components/erp/catalog/category-attributes-field-option-row.tsx",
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

/**
 * Components (docs/auditorias/auditoria-componentes-reutilizaveis.md, R1): the card of a section is
 * `SectionCard`, not the classes written out. The files below still have some (tables, floating
 * panels, forms that are a card only when not embedded); the list can only shrink.
 */
const rawCard = ["Literal", "TemplateElement"].map((node) => ({
  selector: String.raw`${node}[${node === "Literal" ? "value" : "value.raw"}=/rounded-2xl border border-border bg-card/]`,
  message: "Use <SectionCard> (components/shared/admin) instead of writing the card classes.",
}));
const legacyRawCard = [
  "src/components/cms/pages/block-list.tsx",
  "src/components/cms/seo/seo-parts.tsx",
  "src/components/cms/showcase/showcase-parts.tsx",
  "src/components/erp/calendar/month-grid.tsx",
  "src/components/erp/calendar/time-grid.tsx",
  "src/components/erp/catalog/variant-form.tsx",
  "src/components/erp/customers/customer-form.tsx",
  "src/components/erp/dashboard/dashboard-block.tsx",
  "src/components/erp/dashboard/top-items.tsx",
  "src/components/erp/dashboard/week-agenda.tsx",
  "src/components/erp/fairs/fair-form.tsx",
  "src/components/erp/sales/sale-catalog.tsx",
  "src/components/erp/stock/item-form.tsx",
  "src/components/erp/stock/movement-form.tsx",
  "src/components/erp/suppliers/supplier-form.tsx",
  "src/components/shared/admin/data-table.tsx",
  "src/components/shared/admin/section-card.tsx",
  "src/components/shared/media/image-slot.tsx",
];
/** Components (docs/padroes/design-system.md, 6.3): a group of fields is a `FieldGroup`, not a raw fieldset. */
const rawFieldset = {
  selector: 'JSXOpeningElement[name.name="fieldset"]',
  message: "Use FieldGroup (components/shared/admin/field-group) instead of a raw <fieldset>.",
};
/**
 * Nested ifs (the rule `local/no-nested-if`): the files below still have some; the list can only shrink.
 */
const legacyNestedIf = [
  "src/components/cms/editor/language-scope.tsx",
  "src/components/cms/publishing/publish-dialog.tsx",
  "src/components/erp/catalog/variant-form.tsx",
  "src/components/erp/customers/customer-form.tsx",
  "src/components/erp/customers/customer-picker.tsx",
  "src/components/erp/orders/order-chat-panel.tsx",
  "src/components/erp/orders/order-editor.tsx",
  "src/components/erp/orders/portal-chat.tsx",
  "src/components/erp/sales/sale-stock-badge.tsx",
  "src/components/erp/stock/item-form.tsx",
  "src/components/shared/media/add-to-virtual-folder-dialog.tsx",
  "src/components/shared/media/media-picker.tsx",
  "src/components/shared/media/media-upload-dialog.tsx",
  "src/components/site/render/public-page.tsx",
  "src/hooks/shared/use-form-submit.ts",
  "src/lib/cms/publishing/checks.ts",
  "src/lib/erp/catalog/catalog-writes.ts",
  "src/lib/erp/catalog/categories.functions.ts",
  "src/lib/erp/catalog/products.functions.ts",
  "src/lib/erp/costs/costs.functions.ts",
  "src/lib/erp/customers/customers.functions.ts",
  "src/lib/erp/fairs/fairs.functions.ts",
  "src/lib/erp/orders/attachments-purge.ts",
  "src/lib/erp/orders/attachments.functions.ts",
  "src/lib/erp/orders/orders.functions.ts",
  "src/lib/erp/orders/portal-references.functions.ts",
  "src/lib/erp/purchases/purchases.functions.ts",
  "src/lib/erp/purchases/suppliers.functions.ts",
  "src/lib/erp/stock/stock.functions.ts",
  "src/lib/shared/auth/login.functions.ts",
  "src/lib/shared/content/blocks.ts",
  "src/lib/shared/content/public-page.ts",
  "src/lib/shared/content/richtext.ts",
  "src/lib/shared/media/download.functions.ts",
  "src/lib/shared/media/image-info.ts",
  "src/lib/shared/media/media.functions.ts",
  "src/lib/shared/media/sharing.functions.ts",
  "src/lib/shared/media/zip-download.ts",
  "src/lib/shared/storage/server.ts",
  "src/routes/admin/_app/(cms)/site/preview/$pageId.tsx",
  "src/routes/admin/_app/(erp)/calendar.tsx",
];
/**
 * `z.enum([...])` with a list of texts (the rule `local/no-literal-zod-enum`): the files below still
 * have some, all of them request modes used once; the list can only shrink.
 */
const legacyZodEnum = [
  "src/lib/erp/catalog/schemas.ts",
  "src/lib/erp/costs/schemas.ts",
  "src/lib/erp/dashboard/focus.ts",
  "src/lib/erp/fairs/schemas.ts",
  "src/lib/erp/orders/art.functions.ts",
  "src/lib/erp/orders/chat.functions.ts",
  "src/lib/erp/orders/schemas.ts",
  "src/lib/erp/payments/schemas.ts",
  "src/lib/erp/purchases/schemas.ts",
  "src/lib/pdv/sell/schemas.ts",
  "src/lib/shared/auth/schemas.ts",
  "src/lib/shared/content/richtext.ts",
  "src/lib/shared/content/schemas.ts",
  "src/lib/shared/media/schemas.ts",
  "src/lib/shared/media/sharing-schemas.ts",
  "src/lib/shared/notifications/schemas.ts",
];
const inBoth = (a, b) => a.filter((file) => b.includes(file));
const onlyIn = (a, b) => a.filter((file) => !b.includes(file));
const colourExempt = [
  "src/components/shared/ui/color-field.tsx",
  "src/components/shared/ui/chart.tsx",
];

export default tseslint.config(
  { ignores: ["dist", ".output", ".vinxi", ".tanstack", ".wrangler", "src/routeTree.gen.ts"] },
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
      "react-hooks/exhaustive-deps": "error",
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
          patterns: [noSiteContentInCode, serviceRoleModule, ...serviceRoleSourceRules],
        },
      ],
      "react-refresh/only-export-components": ["error", { allowConstantExport: true }],
      // Correctness and clarity (the TypeScript compiler cannot see these).
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/no-useless-empty-export": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-console": "error",
      "no-empty": "error",
      "@typescript-eslint/no-empty-function": "error",
      "no-var": "error",
      "prefer-const": "error",
      "object-shorthand": ["error", "always"],
      "no-duplicate-imports": ["error", { allowSeparateTypeImports: true }],
      "no-else-return": ["error", { allowElseIf: false }],
      "no-nested-ternary": "off",
      "no-throw-literal": "error",
      "no-self-compare": "error",
      "no-template-curly-in-string": "warn",
      "no-useless-concat": "error",
      "no-useless-return": "error",
      "prefer-object-spread": "error",
      "array-callback-return": "error",
      "default-case-last": "error",
      "dot-notation": "off",
      "@typescript-eslint/no-shadow": "off",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
    },
  },
  // Colours (design system), `as unknown as` (types) and section cards (components), see the
  // constants above. A file listed as legacy for one rule still gets the others.
  {
    files: ["src/**/*.tsx"],
    ignores: [...colourExempt, ...legacyTsx, ...legacyRawCard],
    rules: {
      "no-restricted-syntax": ["error", ...colourSelectors, rawFieldset, asUnknownAs, ...rawCard],
    },
  },
  // (files can be empty when no legacy file is left for a rule: ESLint refuses an empty list)
  ...[
    {
      files: onlyIn(legacyTsx, legacyRawCard),
      rules: { "no-restricted-syntax": ["error", ...colourSelectors, rawFieldset, ...rawCard] },
    },
    {
      files: onlyIn(legacyRawCard, legacyTsx),
      rules: { "no-restricted-syntax": ["error", ...colourSelectors, rawFieldset, asUnknownAs] },
    },
    {
      files: inBoth(legacyTsx, legacyRawCard),
      rules: { "no-restricted-syntax": ["error", ...colourSelectors, rawFieldset] },
    },
  ].filter((block) => block.files.length > 0),
  {
    files: colourExempt,
    rules: { "no-restricted-syntax": ["error", asUnknownAs] },
  },
  {
    files: ["src/**/*.ts"],
    ignores: [...legacyTs, "src/routeTree.gen.ts"],
    rules: { "no-restricted-syntax": ["error", asUnknownAs] },
  },
  // Components stay readable (docs/auditorias/auditoria-componentes-reutilizaveis.md, R5): a warning past 600
  // lines. The file below is over it for now (a vendored sidebar); the list can only shrink.
  {
    files: ["src/components/**/*.tsx", "src/routes/**/*.tsx"],
    ignores: ["src/components/shared/ui/sidebar.tsx"],
    rules: { "max-lines": ["warn", { max: 600, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["src/components/shared/ui/**/*.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: {
      local: {
        rules: {
          "no-comments": noComments,
          "imports-together": importsTogether,
          "no-nested-if": noNestedIf,
          "no-empty-jsx": noEmptyJsx,
          "no-magic-strings": noMagicStrings,
          "no-literal-zod-enum": noLiteralZodEnum,
          "no-service-role-dynamic-import": noServiceRoleDynamicImport,
        },
      },
    },
    rules: {
      "local/no-comments": "error",
      "local/imports-together": "error",
      "local/no-nested-if": "error",
      "local/no-empty-jsx": "error",
      "local/no-magic-strings": "error",
      "local/no-literal-zod-enum": "error",
      "local/no-service-role-dynamic-import": "error",
    },
  },
  {
    files: Object.values(serviceRoleAllowed).flat(),
    rules: { "local/no-service-role-dynamic-import": "off" },
  },
  {
    files: legacyNestedIf,
    rules: { "local/no-nested-if": "off" },
  },
  {
    files: legacyZodEnum,
    rules: { "local/no-literal-zod-enum": "off" },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts", "src/lib/shared/payments/fake/**"],
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/lib/shared/payments/fake",
                "@/lib/shared/payments/fake/**",
                "@/lib/shared/payments/test-helpers",
                "**/payments/fake",
                "**/payments/fake/**",
                "**/payments/test-helpers",
              ],
              message:
                "The fake payment gateway and the test helpers are for tests only (*.test.ts) and for the fake directory.",
            },
          ],
        },
      ],
    },
  },
  // Boundaries between the spaces. The point of sale builds on the ERP (one way only).
  ...boundary("erp", ["pdv", "cms", "site", "analytics"]),
  ...boundary("pdv", ["cms", "site", "analytics"]),
  ...boundary("cms", ["erp", "pdv", "site", "analytics"]),
  ...boundary("analytics", ["erp", "pdv", "cms", "site"]),
  ...boundary("site", ["erp", "pdv", "cms", "analytics"]),
  ...boundary("shared", ["erp", "pdv", "cms", "site", "analytics"]),
  {
    files: serviceRoleAllowed.routes,
    rules: {
      "no-restricted-imports": ["error", { paths: [serverOnly], patterns: [noSiteContentInCode] }],
    },
  },
  eslintPluginPrettier,
);
