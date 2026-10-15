import { SUPPORTED_LANGUAGES, type Language, type Translatable } from "./types";

export const slugIn = (slug: Translatable, lang: Language) => slug[lang]?.trim() || slug.pt.trim();

type Node = { id: string; parentId: string | null; slug: Translatable };

export function computePaths(pages: Node[]): Record<string, Record<Language, string>> {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const out: Record<string, Record<Language, string>> = {};
  for (const page of pages) {
    const paths = {} as Record<Language, string>;
    for (const lang of SUPPORTED_LANGUAGES) {
      const parts: string[] = [];
      const seen = new Set<string>();
      let current: Node | undefined = page;
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        const segment = slugIn(current.slug, lang);
        if (segment) parts.unshift(segment);
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
      paths[lang] = parts.length > 0 ? `/${parts.join("/")}` : "/";
    }
    out[page.id] = paths;
  }
  return out;
}

export function pageTree<T extends Node & { sortOrder: number }>(
  pages: T[],
): (T & { depth: number })[] {
  const children = new Map<string | null, T[]>();
  for (const page of pages) {
    const key =
      page.parentId && pages.some((other) => other.id === page.parentId) ? page.parentId : null;
    children.set(key, [...(children.get(key) ?? []), page]);
  }
  const out: (T & { depth: number })[] = [];
  const visit = (parent: string | null, depth: number) => {
    for (const page of (children.get(parent) ?? []).sort((a, b) => a.sortOrder - b.sortOrder)) {
      out.push({ ...page, depth });
      visit(page.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}
