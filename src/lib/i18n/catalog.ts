import type { Language } from "@/lib/language";

export interface CatalogTranslation {
  eyebrow: string;
  heading: string;
  text: string;
  custom: { heading: string; text: string; cta: string };
}

export const catalogTranslations: Record<Language, CatalogTranslation> = {
  pt: {
    eyebrow: "catálogo",
    heading: "Todas as coleções.",
    text: "Cada coleção traduz um lugar em traço e cor, pronta para escolher. Não encontraste a tua memória aqui? Podemos criar uma só para ti.",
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
    custom: {
      heading: "¿No es esto lo que buscas?",
      text: "Trae tu propio recuerdo y nosotros lo traducimos al lenguaje de Memoria Print.",
      cta: "Pedir un print personalizado",
    },
  },
};
