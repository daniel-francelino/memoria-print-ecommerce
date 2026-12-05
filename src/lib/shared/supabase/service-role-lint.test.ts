import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const RULE_IMPORTS = "no-restricted-imports";
const RULE_DYNAMIC = "local/no-service-role-dynamic-import";
const TIMEOUT_MS = 60_000;
const SERVICE_SOURCE = "@/lib/shared/supabase/service.server";

const eslint = new ESLint({ cwd: process.cwd() });

const blockedRules = async (filePath: string, code: string) => {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .map((message) => message.ruleId)
    .filter((id) => id === RULE_IMPORTS || id === RULE_DYNAMIC);
};

const forbiddenFile = "src/lib/erp/orders/probe.ts";
const allowedFiles = [
  "src/lib/site/shop/probe.ts",
  "src/lib/erp/payments/gateway/probe.ts",
  "src/lib/erp/pod/probe.ts",
  "src/lib/shared/jobs/probe.ts",
  "src/routes/api/probe.ts",
];
const forbiddenSources = [
  SERVICE_SOURCE,
  `${SERVICE_SOURCE}.ts`,
  `${SERVICE_SOURCE}.js`,
  "@/lib/shared/supabase/./service.server",
  "@/lib/shared/supabase/service",
  "../../shared/supabase/service.server",
];

describe("service role lint rule", () => {
  it.each(forbiddenSources)(
    "blocks a static import of %s",
    async (source) => {
      const code = `import { x } from "${source}";\nexport { x };\n`;
      expect(await blockedRules(forbiddenFile, code)).toContain(RULE_IMPORTS);
    },
    TIMEOUT_MS,
  );

  it.each(forbiddenSources)(
    "blocks a dynamic import of %s",
    async (source) => {
      const code = `export const load = () => import("${source}");\n`;
      expect(await blockedRules(forbiddenFile, code)).toContain(RULE_DYNAMIC);
    },
    TIMEOUT_MS,
  );

  it(
    "blocks require",
    async () => {
      const code = `export const load = require("${SERVICE_SOURCE}");\n`;
      expect(await blockedRules(forbiddenFile, code)).toContain(RULE_DYNAMIC);
    },
    TIMEOUT_MS,
  );

  it(
    "blocks the sibling import in the supabase folder, but not in the test file",
    async () => {
      const code = 'import { x } from "./service.server";\nexport { x };\n';
      expect(await blockedRules("src/lib/shared/supabase/client.ts", code)).toContain(RULE_IMPORTS);
      expect(await blockedRules("src/lib/shared/supabase/service.server.test.ts", code)).toEqual(
        [],
      );
    },
    TIMEOUT_MS,
  );

  it.each(allowedFiles)(
    "allows %s",
    async (filePath) => {
      const code = `import { x } from "${SERVICE_SOURCE}";\nexport const load = () => import("${SERVICE_SOURCE}");\nexport { x };\n`;
      expect(await blockedRules(filePath, code)).toEqual([]);
    },
    TIMEOUT_MS,
  );
});
