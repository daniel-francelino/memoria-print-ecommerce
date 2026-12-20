export const PAGE_FIRST = 1;
export const PAGE_INVALID = 0;

const PAGE_WINDOW = 1;
const PAGE_TEXT_PATTERN = /^[1-9]\d*$/;

export const PageDecisionKind = {
  Render: "render",
  Redirect: "redirect",
} as const;
export type PageDecisionKind = (typeof PageDecisionKind)[keyof typeof PageDecisionKind];

export type PageDecision = { kind: PageDecisionKind; page: number };

export type PageLink = { kind: "page"; page: number } | { kind: "gap"; key: string };

export const pageCount = (total: number, size: number): number =>
  Math.max(PAGE_FIRST, Math.ceil(Math.max(0, total) / size));

export const pageSlice = <T>(entries: readonly T[], page: number, size: number): T[] => {
  const start = (Math.max(PAGE_FIRST, page) - PAGE_FIRST) * size;
  return entries.slice(start, start + size);
};

export const parsePageParam = (value: unknown): number | undefined => {
  if (value === undefined) return undefined;
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= PAGE_FIRST ? value : PAGE_INVALID;
  }
  if (typeof value === "string" && PAGE_TEXT_PATTERN.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : PAGE_INVALID;
  }
  return PAGE_INVALID;
};

export const decidePage = (requested: number | undefined, last: number): PageDecision => {
  if (requested === undefined) return { kind: PageDecisionKind.Render, page: PAGE_FIRST };
  if (requested === PAGE_INVALID || requested === PAGE_FIRST) {
    return { kind: PageDecisionKind.Redirect, page: PAGE_FIRST };
  }
  if (requested > last) return { kind: PageDecisionKind.Redirect, page: last };
  return { kind: PageDecisionKind.Render, page: requested };
};

export const pageSearch = <T extends { page?: number | undefined }>(
  search: T,
  page: number,
): Omit<T, "page"> & { page?: number } => {
  const { page: _dropped, ...rest } = search;
  return page > PAGE_FIRST ? { ...rest, page } : rest;
};

export const pageLinks = (current: number, last: number): PageLink[] => {
  const wanted = new Set<number>([PAGE_FIRST, last]);
  for (let offset = -PAGE_WINDOW; offset <= PAGE_WINDOW; offset += 1) {
    wanted.add(current + offset);
  }
  const pages = [...wanted].filter((page) => page >= PAGE_FIRST && page <= last);
  pages.sort((left, right) => left - right);
  const links: PageLink[] = [];
  pages.forEach((page, index) => {
    const missing = index === 0 ? 0 : page - (pages[index - 1] ?? page) - 1;
    if (missing === 1) links.push({ kind: "page", page: page - 1 });
    if (missing > 1) links.push({ kind: "gap", key: `gap-${page}` });
    links.push({ kind: "page", page });
  });
  return links;
};
