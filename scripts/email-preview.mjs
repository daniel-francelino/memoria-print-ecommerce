// Renders every e-mail template for every locale with fixture data into .email-preview/.
// Nothing is sent and no environment variable or secret is read.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createServer } from "vite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, ".email-preview");
const LOCALES = ["pt-PT", "pt-BR", "en"];

const server = await createServer({
  root: ROOT,
  configFile: false,
  envFile: false,
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null },
  resolve: { alias: { "@": join(ROOT, "src") } },
});

try {
  const { PREVIEW_FIXTURES } = await server.ssrLoadModule(
    "/src/lib/shared/email/preview-fixtures.ts",
  );
  const { renderEmail } = await server.ssrLoadModule("/src/lib/shared/email/templates.ts");
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const index = [];
  for (const locale of LOCALES) {
    PREVIEW_FIXTURES.forEach((input, position) => {
      const mail = renderEmail(locale, input);
      const name = `${locale}-${String(position).padStart(2, "0")}-${input.template}`;
      writeFileSync(join(OUT, `${name}.html`), mail.html);
      writeFileSync(join(OUT, `${name}.txt`), `${mail.subject}\n\n${mail.text}\n`);
      index.push(`<li><a href="${name}.html">${name}</a></li>`);
    });
  }
  writeFileSync(
    join(OUT, "index.html"),
    `<!DOCTYPE html><meta charset="utf-8"><ul>${index.join("")}</ul>`,
  );
  console.log(`Rendered ${index.length} e-mails to ${OUT}`);
} finally {
  await server.close();
}
