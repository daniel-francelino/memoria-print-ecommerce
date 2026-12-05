import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = "src/lib/site/shop/account";
const FUNCTIONS_SUFFIX = ".functions.ts";
const SERVER_ENTRY = "@tanstack/react-start/server";
const IMPORT_PATTERN = /^import\s[^;]*?from\s+["']([^"']+)["'];?/gms;
const EXPORT_PATTERN =
  /^export\s+(?:async\s+)?(?:const|function|let|var)\s+(\w+)\s*(?::[^=]+)?=?\s*([^\n]*)/gm;
const SAFE_VALUE = /^(?:createServerFn\(|"|'|\d|\[|\{|\/)/;

const files = readdirSync(DIR).filter((name) => name.endsWith(FUNCTIONS_SUFFIX));
const sourceOf = (name: string) => readFileSync(join(DIR, name), "utf8");

describe("account server function modules", () => {
  it("finds the function modules", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s keeps server-only imports out of the client graph", (name) => {
    const specifiers = [...sourceOf(name).matchAll(IMPORT_PATTERN)].map((match) => match[1] ?? "");
    expect(specifiers.filter((s) => s === SERVER_ENTRY || s.startsWith("node:"))).toEqual([]);
  });

  it.each(files)("%s exports only createServerFn functions and constants", (name) => {
    const offenders = [...sourceOf(name).matchAll(EXPORT_PATTERN)]
      .filter((match) => !SAFE_VALUE.test((match[2] ?? "").trim()))
      .map((match) => match[1]);
    expect(offenders).toEqual([]);
  });
});
