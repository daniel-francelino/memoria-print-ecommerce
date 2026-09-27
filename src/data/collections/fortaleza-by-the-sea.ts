import type { Collection } from "./types";
import coastalSol from "@/assets/collections/fortaleza-by-the-sea/coastal-sol.jpg";
import goldenTide from "@/assets/collections/fortaleza-by-the-sea/golden-tide.jpg";
import tropicalNight from "@/assets/collections/fortaleza-by-the-sea/tropical-night.jpg";
import sirenOfTheCoast from "@/assets/collections/fortaleza-by-the-sea/siren-of-the-coast.jpg";
import jangadaNights from "@/assets/collections/fortaleza-by-the-sea/jangada-nights.jpg";
import palmCoast from "@/assets/collections/fortaleza-by-the-sea/palm-coast.jpg";
import fortalezaByTheSeaCover from "@/assets/collections/fortaleza-by-the-sea/fortaleza-by-the-sea.jpg";
import fortaleza from "@/assets/collections/fortaleza-by-the-sea/fortaleza.jpg";
import iracemaFortaleza from "@/assets/collections/fortaleza-by-the-sea/iracema-fortaleza.jpg";
import cearaRockArch from "@/assets/collections/fortaleza-by-the-sea/ceara-rock-arch.jpg";
import cearaCliffs from "@/assets/collections/fortaleza-by-the-sea/ceara-cliffs.jpg";
import tropicalLagoon from "@/assets/collections/fortaleza-by-the-sea/tropical-lagoon.jpg";
import lencoisMaranhenses from "@/assets/collections/fortaleza-by-the-sea/lencois-maranhenses.jpg";
import arvoreDaPreguica from "@/assets/collections/fortaleza-by-the-sea/arvore-da-preguica.jpg";
import ghostCrabBeach from "@/assets/collections/fortaleza-by-the-sea/ghost-crab-beach.jpg";
import tropicalPalmLeaves from "@/assets/collections/fortaleza-by-the-sea/tropical-palm-leaves.jpg";
import sunsetSandbar from "@/assets/collections/fortaleza-by-the-sea/sunset-sandbar.jpg";
import cocktailsByTheSea from "@/assets/collections/fortaleza-by-the-sea/cocktails-by-the-sea.jpg";
import tropicalSunsetBeach from "@/assets/collections/fortaleza-by-the-sea/tropical-sunset-beach.jpg";
import peacefulSunset from "@/assets/collections/fortaleza-by-the-sea/peaceful-sunset.jpg";
import sunsetOcean from "@/assets/collections/fortaleza-by-the-sea/sunset-ocean.jpg";

/**
 * Titles, alt text and descriptions are grounded in the real captions the
 * artist wrote for this board on Pinterest (br.pinterest.com/memoriaprint_/
 * fortaleza-by-the-sea), matched to each local file by visual comparison
 * with the pin thumbnails, then rewritten in the brand's own voice rather
 * than the raw SEO copy Pinterest stores them as.
 */
export const fortalezaByTheSea: Collection = {
  slug: "fortaleza-by-the-sea",
  name: "Fortaleza by the Sea",
  accentClass: "text-azul",
  cover: fortalezaByTheSeaCover,
  description: {
    pt: "A costa do Ceará em traço e cor: barcos, falésias, luar e a vida devagar à beira-mar.",
    en: "The coast of Ceará in line and colour: boats, cliffs, moonlight and the slow life by the sea.",
    es: "La costa de Ceará en trazo y color: barcos, acantilados, luz de luna y la vida despacio junto al mar.",
  },
  prints: [
    {
      id: "coastal-sol",
      title: { pt: "Sol da Costa", en: "Coastal Sol", es: "Sol de la Costa" },
      image: coastalSol,
      format: { width: 735, height: 1105 },
      frameColor: "terracota",
      alt: {
        pt: "Print com pôr do sol laranja sobre o mar, um forte na falésia com palmeira, veleiro azul e folhagem verde",
        en: "Print of an orange sunset over the sea, a fort on the cliff with a palm tree, a blue sailboat and green foliage",
        es: "Print con puesta de sol naranja sobre el mar, un fuerte en el acantilado con palmera, velero azul y follaje verde",
      },
      text: {
        pt: "Um poente sereno sobre o mar, com um forte na falésia e a vida vegetal da costa em terracota e azul.",
        en: "A tranquil sunset over the sea, with a fort on the cliff and the coast's plant life in terracotta and blue.",
        es: "Un atardecer sereno sobre el mar, con un fuerte en el acantilado y la vida vegetal de la costa en terracota y azul.",
      },
    },
    {
      id: "golden-tide",
      title: { pt: "Maré Dourada", en: "Golden Tide", es: "Marea Dorada" },
      image: goldenTide,
      format: { width: 735, height: 1105 },
      frameColor: "azul",
      alt: {
        pt: "Print com o sol a refletir-se em ondas azuis, aves a voar e um coral marinho no canto inferior",
        en: "Print of the sun reflecting on blue waves, birds flying and a sea coral shape in the corner",
        es: "Print con el sol reflejándose en olas azules, aves volando y un coral marino en la esquina",
      },
      text: {
        pt: "O sol a derreter-se sobre as ondas, num poente dourado que fica na memória.",
        en: "The sun melting over the waves, in a golden sunset that stays with you.",
        es: "El sol derritiéndose sobre las olas, en un atardecer dorado que se queda en la memoria.",
      },
    },
    {
      id: "tropical-night",
      title: { pt: "Noite Tropical", en: "Tropical Night", es: "Noche Tropical" },
      image: tropicalNight,
      format: { width: 735, height: 1105 },
      frameColor: "azul",
      alt: {
        pt: "Print noturno com lua crescente, um forte com farol na ponta e um par de chinelos na areia em primeiro plano",
        en: "Night print with a crescent moon, a fort and lighthouse on the point and a pair of flip-flops on the sand in the foreground",
        es: "Print nocturno con luna creciente, un fuerte con faro en la punta y un par de chanclas en la arena en primer plano",
      },
      text: {
        pt: "Uma noite tropical em silêncio, com a lua a desenhar caminho sobre o mar.",
        en: "A quiet tropical night, with the moon drawing a path across the sea.",
        es: "Una noche tropical en silencio, con la luna dibujando un camino sobre el mar.",
      },
    },
    {
      id: "siren-of-the-coast",
      title: { pt: "Sereia da Costa", en: "Siren of the Coast", es: "Sirena de la Costa" },
      image: sirenOfTheCoast,
      format: { width: 735, height: 1105 },
      frameColor: "azul",
      alt: {
        pt: "Print com uma sereia sentada numa rocha à noite, o horizonte da cidade refletido no mar e corais em primeiro plano",
        en: "Print of a mermaid seated on a rock at night, the city skyline reflected on the sea and coral shapes in the foreground",
        es: "Print con una sirena sentada en una roca de noche, el perfil de la ciudad reflejado en el mar y corales en primer plano",
      },
      text: {
        pt: "Uma sereia a observar a cidade ao longe, entre corais e luar.",
        en: "A mermaid watching the city in the distance, among coral and moonlight.",
        es: "Una sirena observando la ciudad a lo lejos, entre corales y luz de luna.",
      },
    },
    {
      id: "jangada-nights",
      title: { pt: "Noites de Jangada", en: "Jangada Nights", es: "Noches de Jangada" },
      image: jangadaNights,
      format: { width: 735, height: 1105 },
      frameColor: "azul",
      alt: {
        pt: "Print noturno com dois pescadores numa jangada, luar sobre o mar e o perfil da cidade ao fundo",
        en: "Night print of two fishermen on a traditional jangada raft, moonlight over the sea and the city skyline in the background",
        es: "Print nocturno con dos pescadores en una jangada, luz de luna sobre el mar y el perfil de la ciudad al fondo",
      },
      text: {
        pt: "Duas figuras numa jangada tradicional, sob o luar do nordeste brasileiro.",
        en: "Two figures on a traditional jangada raft, under the moonlight of Brazil's northeast.",
        es: "Dos figuras en una jangada tradicional, bajo la luz de luna del nordeste brasileño.",
      },
    },
    {
      id: "palm-coast",
      title: { pt: "Costa das Palmeiras", en: "Palm Coast", es: "Costa de Palmeras" },
      image: palmCoast,
      format: { width: 735, height: 1105 },
      frameColor: "azul",
      alt: {
        pt: "Print com duas palmeiras azuis à beira-mar, o perfil da cidade ao longe e o sol entre nuvens",
        en: "Print with two blue palm trees by the sea, the city skyline in the distance and the sun among the clouds",
        es: "Print con dos palmeras azules junto al mar, el perfil de la ciudad a lo lejos y el sol entre nubes",
      },
      text: {
        pt: "Palmeiras a abraçar a costa, com a cidade a espreitar ao longe.",
        en: "Palm trees embracing the coast, with the city peeking in the distance.",
        es: "Palmeras abrazando la costa, con la ciudad asomando a lo lejos.",
      },
    },
    {
      id: "fortaleza-by-the-sea",
      title: {
        pt: "Fortaleza à Beira-Mar",
        en: "Fortaleza by the Sea",
        es: "Fortaleza junto al Mar",
      },
      image: fortalezaByTheSeaCover,
      format: { width: 735, height: 1105 },
      frameColor: "azul",
      alt: {
        pt: "Print com o sol sobre o mar, o perfil de Fortaleza ao longe, um quebra-mar, veleiro e barcos pequenos",
        en: "Print of the sun over the sea, Fortaleza's skyline in the distance, a breakwater, a sailboat and small boats",
        es: "Print con el sol sobre el mar, el perfil de Fortaleza a lo lejos, un rompeolas, un velero y barcos pequeños",
      },
      text: {
        pt: "O horizonte de Fortaleza ao sol, entre o quebra-mar e o mar aberto.",
        en: "Fortaleza's skyline in the sun, between the breakwater and the open sea.",
        es: "El horizonte de Fortaleza al sol, entre el rompeolas y el mar abierto.",
      },
    },
    {
      id: "fortaleza",
      title: { pt: "Fortaleza", en: "Fortaleza", es: "Fortaleza" },
      image: fortaleza,
      format: { width: 736, height: 1104 },
      frameColor: "azul",
      alt: {
        pt: "Print com um longo quebra-mar sobre o mar até ao horizonte e uma pessoa a caminhar sozinha",
        en: "Print of a long breakwater stretching to the horizon over the sea, with a lone figure walking on it",
        es: "Print con un largo rompeolas sobre el mar hasta el horizonte y una persona caminando sola",
      },
      text: {
        pt: "Um caminho solitário sobre o mar, até onde a vista alcança.",
        en: "A solitary path over the sea, as far as the eye can see.",
        es: "Un camino solitario sobre el mar, hasta donde alcanza la vista.",
      },
    },
    {
      id: "iracema-fortaleza",
      title: { pt: "Iracema de Fortaleza", en: "Iracema of Fortaleza", es: "Iracema de Fortaleza" },
      image: iracemaFortaleza,
      format: { width: 736, height: 1104 },
      frameColor: "azul",
      alt: {
        pt: "Print com a estátua de Iracema sobre as rochas, o perfil de Fortaleza ao fundo e barcos no mar",
        en: "Print of the Iracema statue on the rocks, Fortaleza's skyline in the background and boats on the sea",
        es: "Print con la estatua de Iracema sobre las rocas, el perfil de Fortaleza al fondo y barcos en el mar",
      },
      text: {
        pt: "Iracema a olhar o mar de Fortaleza, guardiã da costa.",
        en: "Iracema watching over the sea of Fortaleza, guardian of the coast.",
        es: "Iracema mirando el mar de Fortaleza, guardiana de la costa.",
      },
    },
    {
      id: "ceara-rock-arch",
      title: { pt: "Arco de Rocha do Ceará", en: "Ceará Rock Arch", es: "Arco de Roca de Ceará" },
      image: cearaRockArch,
      format: { width: 736, height: 1104 },
      frameColor: "argila",
      alt: {
        pt: "Print com um arco de rocha terracota sobre o mar e o sol entre nuvens azuis",
        en: "Print of a terracotta rock arch over the sea, with the sun among blue clouds",
        es: "Print con un arco de roca terracota sobre el mar y el sol entre nubes azules",
      },
      text: {
        pt: "O arco de rocha do Ceará, esculpido pelo tempo e pelo mar.",
        en: "Ceará's rock arch, sculpted by time and the sea.",
        es: "El arco de roca de Ceará, esculpido por el tiempo y el mar.",
      },
    },
    {
      id: "ceara-cliffs",
      title: { pt: "Falésias do Ceará", en: "Ceará Cliffs", es: "Acantilados de Ceará" },
      image: cearaCliffs,
      format: { width: 736, height: 1104 },
      frameColor: "argila",
      alt: {
        pt: "Print com falésias de arenito laranja, dunas de areia, palmeiras ao longe e o mar no horizonte",
        en: "Print of orange sandstone cliffs, sand dunes, distant palm trees and the sea on the horizon",
        es: "Print con acantilados de arenisca naranja, dunas de arena, palmeras a lo lejos y el mar en el horizonte",
      },
      text: {
        pt: "As falésias do Ceará, entre dunas e o calor do sol.",
        en: "Ceará's cliffs, between dunes and the warmth of the sun.",
        es: "Los acantilados de Ceará, entre dunas y el calor del sol.",
      },
    },
    {
      id: "tropical-lagoon",
      title: { pt: "Lagoa Tropical", en: "Tropical Lagoon", es: "Laguna Tropical" },
      image: tropicalLagoon,
      format: { width: 736, height: 1040 },
      frameColor: "azul",
      alt: {
        pt: "Print com uma lagoa turquesa, redes suspensas sobre a água, guarda-sóis de palha e uma palmeira",
        en: "Print of a turquoise lagoon, hammocks suspended over the water, straw beach umbrellas and a palm tree",
        es: "Print con una laguna turquesa, hamacas suspendidas sobre el agua, sombrillas de paja y una palmera",
      },
      text: {
        pt: "Redes suspensas sobre uma lagoa cristalina, onde o tempo passa devagar.",
        en: "Hammocks suspended over a crystal-clear lagoon, where time passes slowly.",
        es: "Hamacas suspendidas sobre una laguna cristalina, donde el tiempo pasa despacio.",
      },
    },
    {
      id: "lencois-maranhenses",
      title: { pt: "Lençóis Maranhenses", en: "Lençóis Maranhenses", es: "Lençóis Maranhenses" },
      image: lencoisMaranhenses,
      format: { width: 736, height: 1040 },
      frameColor: "amarelo",
      alt: {
        pt: "Print com as dunas de areia dos Lençóis Maranhenses e uma lagoa azul serpenteando entre elas",
        en: "Print of the Lençóis Maranhenses sand dunes with a blue lagoon winding between them",
        es: "Print con las dunas de arena de Lençóis Maranhenses y una laguna azul serpenteando entre ellas",
      },
      text: {
        pt: "As dunas dos Lençóis Maranhenses, com uma lagoa a serpentear entre a areia.",
        en: "The dunes of Lençóis Maranhenses, with a lagoon winding through the sand.",
        es: "Las dunas de Lençóis Maranhenses, con una laguna serpenteando entre la arena.",
      },
    },
    {
      id: "arvore-da-preguica",
      title: {
        pt: "Árvore da Preguiça",
        en: "The Sloth Tree",
        es: "El Árbol de la Pereza",
      },
      image: arvoreDaPreguica,
      format: { width: 736, height: 1040 },
      frameColor: "azul",
      alt: {
        pt: "Print com a Árvore da Preguiça, o seu tronco curvado pelo vento sobre as dunas de areia",
        en: "Print of the Sloth Tree, its trunk bent by the wind over the sand dunes",
        es: "Print con el Árbol de la Pereza, su tronco curvado por el viento sobre las dunas de arena",
      },
      text: {
        pt: "A Árvore da Preguiça, curvada pelo vento que nunca para no Ceará.",
        en: "The Sloth Tree, bent by the wind that never stops in Ceará.",
        es: "El Árbol de la Pereza, curvado por el viento que nunca para en Ceará.",
      },
    },
    {
      id: "ghost-crab-beach",
      title: {
        pt: "Praia do Caranguejo-Fantasma",
        en: "Ghost Crab Beach",
        es: "Playa del Cangrejo Fantasma",
      },
      image: ghostCrabBeach,
      format: { width: 736, height: 1040 },
      frameColor: "amarelo",
      alt: {
        pt: "Print com um pequeno caranguejo-fantasma na areia, o mar e o sol ao fundo",
        en: "Print of a little ghost crab on the sand, with the sea and the sun in the background",
        es: "Print con un pequeño cangrejo fantasma en la arena, con el mar y el sol al fondo",
      },
      text: {
        pt: "Um pequeno caranguejo-fantasma, o detalhe que só quem para para ver a praia encontra.",
        en: "A little ghost crab, the detail only those who stop to look at the beach ever find.",
        es: "Un pequeño cangrejo fantasma, el detalle que solo encuentra quien se detiene a mirar la playa.",
      },
    },
    {
      id: "tropical-palm-leaves",
      title: {
        pt: "Folhas de Palmeira Tropical",
        en: "Tropical Palm Leaves",
        es: "Hojas de Palmera Tropical",
      },
      image: tropicalPalmLeaves,
      format: { width: 736, height: 1040 },
      frameColor: "azul",
      alt: {
        pt: "Print em close-up de folhas de palmeira azuis contra o céu com o sol e nuvens",
        en: "Close-up print of blue palm leaves against the sky with the sun and clouds",
        es: "Print en primer plano de hojas de palmera azules contra el cielo con el sol y nubes",
      },
      text: {
        pt: "Folhas de palmeira a filtrar o sol, num close-up que é só verão.",
        en: "Palm leaves filtering the sun, in a close-up that's pure summer.",
        es: "Hojas de palmera filtrando el sol, en un primer plano que es puro verano.",
      },
    },
    {
      id: "sunset-sandbar",
      title: {
        pt: "Banco de Areia ao Pôr do Sol",
        en: "Sunset Sandbar",
        es: "Banco de Arena al Atardecer",
      },
      image: sunsetSandbar,
      format: { width: 736, height: 1040 },
      frameColor: "amarelo",
      alt: {
        pt: "Print com pegadas na areia a seguir até ao pôr do sol e uma pipa de kitesurf no céu",
        en: "Print of footprints in the sand leading toward the sunset, with a kitesurfing kite in the sky",
        es: "Print con huellas en la arena que llevan hasta la puesta de sol y una cometa de kitesurf en el cielo",
      },
      text: {
        pt: "Pegadas na areia a caminho do pôr do sol, com uma pipa a dançar no céu.",
        en: "Footprints in the sand on the way to the sunset, with a kite dancing in the sky.",
        es: "Huellas en la arena camino a la puesta de sol, con una cometa bailando en el cielo.",
      },
    },
    {
      id: "cocktails-by-the-sea",
      title: { pt: "Cocktails à Beira-Mar", en: "Cocktails by the Sea", es: "Cócteles junto al Mar" },
      image: cocktailsByTheSea,
      format: { width: 736, height: 1040 },
      frameColor: "azul",
      alt: {
        pt: "Print com dois copos de cocktail sobre um muro de pedra à beira-mar e o sol ao fundo",
        en: "Print of two cocktail glasses on a stone ledge by the sea, with the sun in the background",
        es: "Print con dos copas de cóctel sobre un muro de piedra junto al mar y el sol al fondo",
      },
      text: {
        pt: "Dois copos à beira-mar, para brindar ao fim de tarde.",
        en: "Two glasses by the sea, to toast the end of the afternoon.",
        es: "Dos copas junto al mar, para brindar por el final de la tarde.",
      },
    },
    {
      id: "tropical-sunset-beach",
      title: {
        pt: "Praia do Pôr do Sol Tropical",
        en: "Tropical Sunset Beach",
        es: "Playa del Atardecer Tropical",
      },
      image: tropicalSunsetBeach,
      format: { width: 736, height: 1040 },
      frameColor: "azul",
      alt: {
        pt: "Print com o pôr do sol sobre o mar emoldurado por folhas de palmeira e duas figuras na água rasa",
        en: "Print of the sunset over the sea framed by palm leaves, with two figures standing in the shallow water",
        es: "Print con la puesta de sol sobre el mar enmarcada por hojas de palmera y dos figuras en el agua poco profunda",
      },
      text: {
        pt: "O pôr do sol emoldurado por folhas de palmeira, com um veleiro parado no tempo.",
        en: "The sunset framed by palm leaves, with a sailboat still in time.",
        es: "La puesta de sol enmarcada por hojas de palmera, con un velero detenido en el tiempo.",
      },
    },
    {
      id: "peaceful-sunset",
      title: { pt: "Pôr do Sol Tranquilo", en: "Peaceful Sunset", es: "Atardecer Tranquilo" },
      image: peacefulSunset,
      format: { width: 736, height: 1040 },
      frameColor: "azul",
      alt: {
        pt: "Print com um casal sentado em cadeiras de praia a observar o pôr do sol sobre o mar",
        en: "Print of a couple sitting in beach chairs watching the sunset over the sea",
        es: "Print con una pareja sentada en sillas de playa observando la puesta de sol sobre el mar",
      },
      text: {
        pt: "Duas figuras sentadas a ver o sol descer, devagar, sobre o mar.",
        en: "Two figures sitting and watching the sun go down, slowly, over the sea.",
        es: "Dos figuras sentadas viendo el sol descender, despacio, sobre el mar.",
      },
    },
    {
      id: "sunset-ocean",
      title: { pt: "Oceano ao Pôr do Sol", en: "Sunset Ocean", es: "Océano al Atardecer" },
      image: sunsetOcean,
      format: { width: 736, height: 1040 },
      frameColor: "azul",
      alt: {
        pt: "Print com ondas azuis e o reflexo alaranjado do pôr do sol a chegar até à praia",
        en: "Print of blue waves with the orange reflection of the sunset reaching the shore",
        es: "Print con olas azules y el reflejo anaranjado de la puesta de sol llegando hasta la playa",
      },
      text: {
        pt: "Ondas azuis e o reflexo do pôr do sol a chegar até à praia, sem pressa.",
        en: "Blue waves and the sunset's reflection reaching the shore, unhurried.",
        es: "Olas azules y el reflejo de la puesta de sol llegando hasta la playa, sin prisa.",
      },
    },
  ],
};
