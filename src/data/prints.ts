import type { Language } from "@/lib/language";
import printLitoral from "@/assets/print-litoral.jpg";
import printDeserto from "@/assets/print-deserto.jpg";
import printVaso from "@/assets/print-vaso.jpg";

export interface PrintText {
  title: string;
  text: string;
  note: string;
  alt: string;
}

export interface PrintItem {
  id: string;
  image: string;
  accentClass: string;
  translations: Record<Language, PrintText>;
}

/**
 * Signature print catalogue. Single source of truth: used by both the
 * home page teaser ("Collections" section) and the /catalogo page.
 * No API — new pieces are simply added here.
 */
export const prints: PrintItem[] = [
  {
    id: "litoral",
    image: printLitoral,
    accentClass: "text-azul",
    translations: {
      pt: {
        title: "O Litoral",
        text: "A luz intensa, as cores vivas e a vida que acontece devagar perto do mar. A origem de tudo.",
        note: "a luz das cinco da tarde",
        alt: "Print com sol espiral amarelo, onda azul, estrela e folha de palmeira sobre papel areia",
      },
      en: {
        title: "The Coast",
        text: "The intense light, the vivid colours and the life that happens slowly by the sea. The origin of it all.",
        note: "the light at five in the afternoon",
        alt: "Print with a yellow spiral sun, blue wave, star and palm leaf on sand-coloured paper",
      },
      es: {
        title: "El Litoral",
        text: "La luz intensa, los colores vivos y la vida que transcurre despacio junto al mar. El origen de todo.",
        note: "la luz de las cinco de la tarde",
        alt: "Print con sol espiral amarillo, ola azul, estrella y hoja de palmera sobre papel color arena",
      },
    },
  },
  {
    id: "deserto",
    image: printDeserto,
    accentClass: "text-cacto",
    translations: {
      pt: {
        title: "O Deserto e a Caatinga",
        text: "Calma. Silêncio. A beleza do que é árido e resistente. Menos pode ser imenso.",
        note: "menos pode ser imenso",
        alt: "Print com cacto verde, sol terracota no horizonte e estrelas sobre papel areia",
      },
      en: {
        title: "The Desert and the Caatinga",
        text: "Calm. Silence. The beauty of what is arid and resilient. Less can be immense.",
        note: "less can be immense",
        alt: "Print with a green cactus, a terracotta sun on the horizon and stars on sand-coloured paper",
      },
      es: {
        title: "El Desierto y la Caatinga",
        text: "Calma. Silencio. La belleza de lo árido y resistente. Menos puede ser inmenso.",
        note: "menos puede ser inmenso",
        alt: "Print con cactus verde, sol terracota en el horizonte y estrellas sobre papel color arena",
      },
    },
  },
  {
    id: "artesanal",
    image: printVaso,
    accentClass: "text-argila",
    translations: {
      pt: {
        title: "O Artesanal",
        text: "A imperfeição do feito à mão, transformada em cultura visual com acabamento moderno.",
        note: "feito devagar, feito para ficar",
        alt: "Print com três vasos de cerâmica em argila e terracota com folha verde sobre papel areia",
      },
      en: {
        title: "The Handmade",
        text: "The imperfection of what's handmade, turned into visual culture with a modern finish.",
        note: "made slowly, made to stay",
        alt: "Print with three ceramic vases in clay and terracotta tones with a green leaf on sand-coloured paper",
      },
      es: {
        title: "Lo Artesanal",
        text: "La imperfección de lo hecho a mano, transformada en cultura visual con acabado moderno.",
        note: "hecho despacio, hecho para quedarse",
        alt: "Print con tres jarrones de cerámica en tonos arcilla y terracota con una hoja verde sobre papel color arena",
      },
    },
  },
];
