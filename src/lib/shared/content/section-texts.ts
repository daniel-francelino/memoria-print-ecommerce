export interface HomeTranslation {
  hero: {
    eyebrow: string;
    titleTop: string;
    titleBottomPre: string;
    titleHighlight: string;
    subtitle: string;
    subtitle2: string;
    ctaPrimary: string;
    ctaSecondary: string;
    imageAlt: string;
    caption: string;
  };
  markets: {
    eyebrow: string;
    heading: string;
    text: string;
    invitation: string;
    caption: string;
    videoLabel: string;
    prevLabel: string;
    nextLabel: string;
    goToLabel: string;
    photosAlt: string[];
  };
  manifesto: { line1: string; line2: string; text: string };
  paths: {
    eyebrow: string;
    heading: string;
    signature: { eyebrow: string; heading: string; text: string; cta: string };
    custom: { eyebrow: string; heading: string; text: string; cta: string };
  };
  collections: { eyebrow: string; heading: string; text: string; viewAll: string };
  custom: {
    eyebrow: string;
    heading: string;
    text: string;
    referencesLabel: string;
    references: string[];
    steps: { number: string; title: string; text: string }[];
    cta: string;
    ctaNote: string;
    imagesAlt: string[];
  };
  values: { eyebrow: string; heading: string; items: { title: string; text: string }[] };
  story: {
    eyebrow: string;
    heading: string;
    paragraphs: string[];
    imageAlt: string;
    captionThen: string;
    captionNow: string;
  };
  quote: string;
  finalCta: {
    heading1: string;
    heading2: string;
    text: string;
    ctaSignature: string;
    ctaCustom: string;
  };
}

export interface CatalogTranslation {
  eyebrow: string;
  heading: string;
  text: string;
  searchLabel: string;
  searchPlaceholder: string;
  filterAllLabel: string;
  noResults: string;
  custom: { heading: string; text: string; cta: string };
}

export interface CommonTranslation {
  printCta: string;
  close: string;
  whatsapp: {
    generic: string;
    custom: string;
    perPrint: (title: string) => string;
  };
}
