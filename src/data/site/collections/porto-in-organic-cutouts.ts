import type { Collection } from "@/lib/shared/content/collections-types";
import portoAfterDark from "@/assets/site/collections/porto-in-organic-cutouts/porto-after-dark.webp";
import domLuisIBridge from "@/assets/site/collections/porto-in-organic-cutouts/dom-luis-i-bridge.webp";
import clerigosTower from "@/assets/site/collections/porto-in-organic-cutouts/clerigos-tower.webp";
import jardimDoMorro from "@/assets/site/collections/porto-in-organic-cutouts/jardim-do-morro.webp";
import crystalPalaceGardens from "@/assets/site/collections/porto-in-organic-cutouts/crystal-palace-gardens.webp";
import clerigosTowerIlluminated from "@/assets/site/collections/porto-in-organic-cutouts/clerigos-tower-illuminated.webp";
import lightsOfMatosinhos from "@/assets/site/collections/porto-in-organic-cutouts/lights-of-matosinhos.webp";
import livrariaLello from "@/assets/site/collections/porto-in-organic-cutouts/livraria-lello.webp";
import saoBentoStation from "@/assets/site/collections/porto-in-organic-cutouts/sao-bento-station.webp";
import ribeiraDoPorto from "@/assets/site/collections/porto-in-organic-cutouts/ribeira-do-porto.webp";

/**
 * Titles, alt text and descriptions are grounded in the real captions the
 * artist wrote for this board on Pinterest (br.pinterest.com/memoriaprint_/
 * porto-in-organic-cutouts), matched to each local file by the landmark each
 * caption names, then rewritten in the brand's own voice rather than the
 * raw SEO copy Pinterest stores them as.
 */
export const portoInOrganicCutouts: Collection = {
  slug: "porto-in-organic-cutouts",
  name: "Porto in Organic Cutouts",
  accentClass: "text-terracota",
  cover: ribeiraDoPorto,
  description: {
    pt: "O Porto em recortes orgânicos: pontes, azulejos, jardins e as noites que acendem a cidade.",
    en: "Porto in organic cutouts: bridges, tiles, gardens and the nights that light up the city.",
    es: "Oporto en recortes orgánicos: puentes, azulejos, jardines y las noches que encienden la ciudad.",
  },
  prints: [
    {
      id: "ribeira-do-porto",
      title: { pt: "Ribeira do Porto", en: "Ribeira do Porto", es: "Ribeira de Oporto" },
      image: ribeiraDoPorto,
      format: { width: 735, height: 919 },
      alt: {
        pt: "Print com o casario colorido da Ribeira do Porto, veleiros tradicionais no rio Douro e a Ponte Dom Luís I ao fundo",
        en: "Print of the colourful houses of Ribeira do Porto, traditional sailboats on the Douro and the Dom Luís I Bridge in the background",
        es: "Print con las casas coloridas de la Ribeira de Oporto, veleros tradicionales en el Duero y el Puente Dom Luis I al fondo",
      },
      text: {
        pt: "O casario colorido da Ribeira, com os barcos rabelos a descansar no Douro.",
        en: "The colourful houses of the Ribeira, with traditional rabelo boats resting on the Douro.",
        es: "Las casas coloridas de la Ribeira, con los barcos rabelos descansando en el Duero.",
      },
    },
    {
      id: "dom-luis-i-bridge",
      title: {
        pt: "Ponte Dom Luís I",
        en: "Dom Luís I Bridge",
        es: "Puente Dom Luis I",
      },
      image: domLuisIBridge,
      format: { width: 736, height: 1104 },
      alt: {
        pt: "Print com a Ponte Dom Luís I sobre o rio Douro, casario colorido e um veleiro tradicional no rio",
        en: "Print of the Dom Luís I Bridge over the Douro river, colourful riverside houses and a traditional sailboat",
        es: "Print con el Puente Dom Luis I sobre el río Duero, casas coloridas junto al río y un velero tradicional",
      },
      text: {
        pt: "A ponte que atravessa o Douro, com o casario colorido do Porto à sua sombra.",
        en: "The bridge that crosses the Douro, with Porto's colourful houses in its shadow.",
        es: "El puente que cruza el Duero, con las casas coloridas de Oporto a su sombra.",
      },
    },
    {
      id: "clerigos-tower",
      title: { pt: "Torre dos Clérigos", en: "Clérigos Tower", es: "Torre de los Clérigos" },
      image: clerigosTower,
      format: { width: 736, height: 981 },
      alt: {
        pt: "Print com a Torre dos Clérigos ao pôr do sol, rodeada de árvores e casario do Porto",
        en: "Print of the Clérigos Tower at sunset, surrounded by trees and Porto's rooftops",
        es: "Print con la Torre de los Clérigos al atardecer, rodeada de árboles y tejados de Oporto",
      },
      text: {
        pt: "A torre que se vê de qualquer canto do Porto, ao fim da tarde.",
        en: "The tower you can see from every corner of Porto, at the end of the day.",
        es: "La torre que se ve desde cualquier rincón de Oporto, al final de la tarde.",
      },
    },
    {
      id: "jardim-do-morro",
      title: { pt: "Jardim do Morro", en: "Jardim do Morro", es: "Jardim do Morro" },
      image: jardimDoMorro,
      format: { width: 736, height: 981 },
      alt: {
        pt: "Print com pessoas sentadas num banco a ver o pôr do sol sobre o Porto e o rio Douro",
        en: "Print of people sitting on a bench watching the sunset over Porto and the Douro river",
        es: "Print con personas sentadas en un banco viendo la puesta de sol sobre Oporto y el río Duero",
      },
      text: {
        pt: "A vista do Jardim do Morro, para ver o Porto a apanhar cor ao fim do dia.",
        en: "The view from Jardim do Morro, watching Porto catch the light at the end of the day.",
        es: "La vista desde Jardim do Morro, viendo Oporto teñirse de color al final del día.",
      },
    },
    {
      id: "crystal-palace-gardens",
      title: {
        pt: "Jardins do Palácio de Cristal",
        en: "Crystal Palace Gardens",
        es: "Jardines del Palacio de Cristal",
      },
      image: crystalPalaceGardens,
      format: { width: 736, height: 981 },
      alt: {
        pt: "Print com os Jardins do Palácio de Cristal, dois pavões, flores coloridas e vista sobre o rio Douro",
        en: "Print of the Crystal Palace Gardens, two peacocks, colourful flowers and a view over the Douro river",
        es: "Print con los Jardines del Palacio de Cristal, dos pavos reales, flores de colores y vista sobre el río Duero",
      },
      text: {
        pt: "Pavões a passear entre flores, com o Douro lá em baixo a brilhar ao sol.",
        en: "Peacocks strolling among flowers, with the Douro glinting in the sun below.",
        es: "Pavos reales paseando entre flores, con el Duero brillando al sol más abajo.",
      },
    },
    {
      id: "clerigos-tower-illuminated",
      title: {
        pt: "Torre dos Clérigos Iluminada",
        en: "Clérigos Tower at Night",
        es: "Torre de los Clérigos Iluminada",
      },
      image: clerigosTowerIlluminated,
      format: { width: 736, height: 981 },
      alt: {
        pt: "Print noturno com a Torre dos Clérigos iluminada, lua crescente e telhados do Porto",
        en: "Night print of the Clérigos Tower lit up, a crescent moon and Porto's rooftops",
        es: "Print nocturno con la Torre de los Clérigos iluminada, luna creciente y tejados de Oporto",
      },
      text: {
        pt: "A torre a brilhar sobre os telhados do Porto, sob a lua.",
        en: "The tower glowing over Porto's rooftops, under the moon.",
        es: "La torre brillando sobre los tejados de Oporto, bajo la luna.",
      },
    },
    {
      id: "lights-of-matosinhos",
      title: { pt: "Luzes de Matosinhos", en: "Lights of Matosinhos", es: "Luces de Matosinhos" },
      image: lightsOfMatosinhos,
      format: { width: 736, height: 981 },
      alt: {
        pt: "Print com fogo de artifício sobre a praia de Matosinhos, barcos decorados e multidão à beira-mar",
        en: "Print of fireworks over Matosinhos beach, decorated boats and a crowd by the sea",
        es: "Print con fuegos artificiales sobre la playa de Matosinhos, barcos decorados y multitud junto al mar",
      },
      text: {
        pt: "Noite de festa em Matosinhos, entre fogo de artifício e barcos enfeitados.",
        en: "A festival night in Matosinhos, among fireworks and decorated boats.",
        es: "Una noche de fiesta en Matosinhos, entre fuegos artificiales y barcos engalanados.",
      },
    },
    {
      id: "livraria-lello",
      title: { pt: "Livraria Lello", en: "Livraria Lello", es: "Livraria Lello" },
      image: livrariaLello,
      format: { width: 736, height: 1104 },
      alt: {
        pt: "Print do interior da Livraria Lello, com a escadaria vermelha e estantes de livros",
        en: "Print of the inside of Livraria Lello, with its red staircase and bookshelves",
        es: "Print del interior de la Livraria Lello, con su escalera roja y estanterías de libros",
      },
      text: {
        pt: "A escadaria vermelha mais fotografada do Porto, entre livros e vitrais.",
        en: "Porto's most photographed red staircase, among books and stained glass.",
        es: "La escalera roja más fotografiada de Oporto, entre libros y vitrales.",
      },
    },
    {
      id: "sao-bento-station",
      title: {
        pt: "Estação de São Bento",
        en: "São Bento Station",
        es: "Estación de São Bento",
      },
      image: saoBentoStation,
      format: { width: 736, height: 981 },
      alt: {
        pt: "Print do átrio da Estação de São Bento, com azulejos azuis e um relógio antigo",
        en: "Print of São Bento Station's hall, with blue tiles and an old clock",
        es: "Print del vestíbulo de la Estación de São Bento, con azulejos azules y un reloj antiguo",
      },
      text: {
        pt: "Os azulejos que contam a história de Portugal, mesmo à entrada da estação.",
        en: "The tiles that tell Portugal's history, right at the station's entrance.",
        es: "Los azulejos que cuentan la historia de Portugal, justo a la entrada de la estación.",
      },
    },
    {
      id: "porto-after-dark",
      title: { pt: "Porto ao Anoitecer", en: "Porto After Dark", es: "Oporto al Anochecer" },
      image: portoAfterDark,
      format: { width: 736, height: 981 },
      alt: {
        pt: "Print com uma rua de paralelos em Porto à noite, esplanadas iluminadas, luzes penduradas e plantas em vasos",
        en: "Print of a cobblestone street in Porto at night, lit-up cafés, string lights and potted plants",
        es: "Print con una calle empedrada de Oporto de noche, terrazas iluminadas, luces colgantes y plantas en macetas",
      },
      text: {
        pt: "Uma rua de Porto que só ganha vida depois do pôr do sol, entre luzes penduradas e esplanadas.",
        en: "A street in Porto that only comes alive after sunset, among string lights and café terraces.",
        es: "Una calle de Oporto que solo cobra vida después del atardecer, entre luces colgantes y terrazas.",
      },
    },
  ],
};
