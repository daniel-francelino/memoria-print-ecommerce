export const X_DEFAULT = "x-default";
export const X_DEFAULT_LANGUAGE = "en";

export type HreflangLink = { hreflang: string; href: string };

export const withXDefault = (alternates: HreflangLink[]): HreflangLink[] => {
  const emitted = alternates.filter((link) => link.hreflang !== X_DEFAULT);
  const target = emitted.find((link) => link.hreflang === X_DEFAULT_LANGUAGE) ?? emitted[0];
  return target ? [...emitted, { hreflang: X_DEFAULT, href: target.href }] : emitted;
};
