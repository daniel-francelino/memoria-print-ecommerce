import type { Language } from "@/lib/language";

/** Shared copy used by components that render on every page (header, footer). */
export interface CommonTranslation {
  nav: { collections: string; custom: string; brand: string; story: string };
  headerCta: string;
  footerTagline: string;
  printCta: string;
  whatsapp: {
    generic: string;
    signature: string;
    custom: string;
    perPrint: (title: string) => string;
  };
}

export const commonTranslations: Record<Language, CommonTranslation> = {
  pt: {
    nav: {
      collections: "Coleções",
      custom: "Personalizado",
      brand: "A marca",
      story: "A história",
    },
    headerCta: "Ver prints",
    footerTagline: "Arte mural nascida de memórias. Feita com intenção.",
    printCta: "Quero este print",
    whatsapp: {
      generic: "Olá! Gostava de saber mais sobre os prints da Memoria Print.",
      signature: "Olá! Gostava de saber mais sobre os prints autorais da Memoria Print.",
      custom: "Olá! Quero encomendar um print personalizado com a minha memória.",
      perPrint: (title) => `Olá! Quero saber mais sobre o print "${title}".`,
    },
  },
  en: {
    nav: {
      collections: "Collections",
      custom: "Custom",
      brand: "The brand",
      story: "Our story",
    },
    headerCta: "See the prints",
    footerTagline: "Wall art born from memories. Made with intention.",
    printCta: "I want this print",
    whatsapp: {
      generic: "Hi! I'd like to know more about Memoria Print's prints.",
      signature: "Hi! I'd like to know more about Memoria Print's signature prints.",
      custom: "Hi! I'd like to order a custom print with my own memory.",
      perPrint: (title) => `Hi! I'd like to know more about the "${title}" print.`,
    },
  },
  es: {
    nav: {
      collections: "Colecciones",
      custom: "Personalizado",
      brand: "La marca",
      story: "Nuestra historia",
    },
    headerCta: "Ver los prints",
    footerTagline: "Arte mural nacido de recuerdos. Hecho con intención.",
    printCta: "Quiero este print",
    whatsapp: {
      generic: "¡Hola! Me gustaría saber más sobre los prints de Memoria Print.",
      signature: "¡Hola! Me gustaría saber más sobre los prints de autor de Memoria Print.",
      custom: "¡Hola! Quiero encargar un print personalizado con mi recuerdo.",
      perPrint: (title) => `¡Hola! Quiero saber más sobre el print "${title}".`,
    },
  },
};
