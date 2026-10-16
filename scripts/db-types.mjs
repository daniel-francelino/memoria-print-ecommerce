// Generates src/lib/shared/supabase/database.types.ts from the local Supabase database
// (`supabase start` applies supabase/migrations first). Run it with `npm run db:types` after
// every migration; docs/auditorias/auditoria-tipagem-contratos.md (F1).
//
// One adjustment is made to what the CLI writes: the arguments of the database functions accept
// `null`. The CLI types an argument without a default as required and non-null, but every
// function of this project treats a null argument as "not given" (the callers pass `null` for
// an optional filter), so the nullable form is the true contract.
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const OUT = "src/lib/shared/supabase/database.types.ts";
const raw = execSync("npx --yes supabase gen types typescript --local --schema public", {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
  stdio: ["ignore", "pipe", "inherit"],
});

/**
 * Columns a BEFORE INSERT trigger always fills (the CLI cannot know): optional on insert.
 * `slug` of categories and collections is made from the name by `catalog_slug()`.
 */
const filledByTrigger = { product_categories: ["slug"], collections: ["slug"] };

function optionalOnInsert(source) {
  let result = source;
  for (const [table, columns] of Object.entries(filledByTrigger)) {
    const start = result.indexOf(`"${table}":`);
    const insert = start < 0 ? -1 : result.indexOf("Insert: {", start);
    if (insert < 0) continue;
    let depth = 0;
    let end = insert;
    for (let i = result.indexOf("{", insert); i < result.length; i++) {
      if (result[i] === "{") depth++;
      else if (result[i] === "}" && --depth === 0) {
        end = i;
        break;
      }
    }
    let block = result.slice(insert, end);
    for (const column of columns) block = block.replace(`"${column}":`, `"${column}"?:`);
    result = result.slice(0, insert) + block + result.slice(end);
  }
  return result;
}

/** Adds `| null` to every property of the `Args: { ... }` blocks (not to `Record<...>`). */
function nullableArgs(source) {
  let out = "";
  let index = 0;
  const marker = /Args:\s*\{/g;
  for (let match = marker.exec(source); match; match = marker.exec(source)) {
    const open = match.index + match[0].length - 1;
    let depth = 0;
    let close = open;
    for (; close < source.length; close++) {
      if (source[close] === "{") depth++;
      else if (source[close] === "}" && --depth === 0) break;
    }
    const body = source.slice(open + 1, close);
    const props = [];
    let level = 0;
    let current = "";
    for (const char of body) {
      if ("{[(<".includes(char)) level++;
      else if ("}])>".includes(char)) level--;
      if ((char === "," || char === ";") && level === 0) {
        props.push(current);
        current = "";
      } else current += char;
    }
    if (current.trim()) props.push(current);
    const rewritten = props
      .map((prop) => {
        const split = prop.indexOf(":");
        const name = prop.slice(0, split);
        const type = prop.slice(split + 1).trim();
        return type.endsWith("| null") ? prop : `${name}: ${type} | null`;
      })
      .join(",");
    out += source.slice(index, open + 1) + rewritten + source.slice(close, close);
    index = close;
    marker.lastIndex = close;
  }
  return out + source.slice(index);
}

writeFileSync(OUT, optionalOnInsert(nullableArgs(raw)));
execSync(`npx prettier --write ${OUT}`, { stdio: "inherit" });
console.log(`Wrote ${OUT}`);
