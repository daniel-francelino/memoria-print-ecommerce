import type { Language } from "@/lib/shared/language";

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

export const catalogTranslations: Record<Language, CatalogTranslation> = {
  pt: {
    eyebrow: "catálogo",
    heading: "Todas as coleções.",
    text: "Cada coleção traduz um lugar em traço e cor, pronta para escolher. Não encontraste a tua memória aqui? Podemos criar uma só para ti.",
    searchLabel: "Procurar prints",
    searchPlaceholder: "Procurar por nome...",
    filterAllLabel: "Todas",
    noResults:
      "Não encontrámos nenhum print com esse nome. Tenta outra palavra, ou pede-nos um print personalizado.",
    custom: {
      heading: "Não é isto que procuras?",
      text: "Traz a tua própria memória e nós traduzimo-la para a linguagem da Memoria Print.",
      cta: "Pedir um print personalizado",
    },
  },
  en: {
    eyebrow: "catalogue",
    heading: "All collections.",
    text: "Every collection translates a place into line and colour, ready to choose. Didn't find your memory here? We can create one just for you.",
    searchLabel: "Search prints",
    searchPlaceholder: "Search by name...",
    filterAllLabel: "All",
    noResults:
      "We couldn't find a print with that name. Try another word, or ask us for a custom print.",
    custom: {
      heading: "Not quite what you're looking for?",
      text: "Bring your own memory and we'll translate it into the language of Memoria Print.",
      cta: "Request a custom print",
    },
  },
  es: {
    eyebrow: "catálogo",
    heading: "Todas las colecciones.",
    text: "Cada colección traduce un lugar en trazo y color, lista para elegir. ¿No encontraste tu recuerdo aquí? Podemos crear uno solo para ti.",
    searchLabel: "Buscar prints",
    searchPlaceholder: "Buscar por nombre...",
    filterAllLabel: "Todas",
    noResults:
      "No encontramos ningún print con ese nombre. Prueba con otra palabra, o pídenos un print personalizado.",
    custom: {
      heading: "¿No es esto lo que buscas?",
      text: "Trae tu propio recuerdo y nosotros lo traducimos al lenguaje de Memoria Print.",
      cta: "Pedir un print personalizado",
    },
  },
};
