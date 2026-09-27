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
      title: "Coastal Sol",
      image: coastalSol,
      alt: {
        pt: "Print com pôr do sol laranja sobre o mar, um forte na falésia com palmeira, veleiro azul e folhagem verde",
        en: "Print of an orange sunset over the sea, a fort on the cliff with a palm tree, a blue sailboat and green foliage",
        es: "Print con puesta de sol naranja sobre el mar, un fuerte en el acantilado con palmera, velero azul y follaje verde",
      },
    },
    {
      id: "golden-tide",
      title: "Golden Tide",
      image: goldenTide,
      alt: {
        pt: "Print com o sol a refletir-se em ondas azuis, aves a voar e um coral marinho no canto inferior",
        en: "Print of the sun reflecting on blue waves, birds flying and a sea coral shape in the corner",
        es: "Print con el sol reflejándose en olas azules, aves volando y un coral marino en la esquina",
      },
    },
    {
      id: "tropical-night",
      title: "Tropical Night",
      image: tropicalNight,
      alt: {
        pt: "Print noturno com lua crescente, um forte com farol na ponta e um par de chinelos na areia em primeiro plano",
        en: "Night print with a crescent moon, a fort and lighthouse on the point and a pair of flip-flops on the sand in the foreground",
        es: "Print nocturno con luna creciente, un fuerte con faro en la punta y un par de chanclas en la arena en primer plano",
      },
    },
    {
      id: "siren-of-the-coast",
      title: "Siren of the Coast",
      image: sirenOfTheCoast,
      alt: {
        pt: "Print com uma sereia sentada numa rocha à noite, o horizonte da cidade refletido no mar e corais em primeiro plano",
        en: "Print of a mermaid seated on a rock at night, the city skyline reflected on the sea and coral shapes in the foreground",
        es: "Print con una sirena sentada en una roca de noche, el perfil de la ciudad reflejado en el mar y corales en primer plano",
      },
    },
    {
      id: "jangada-nights",
      title: "Jangada Nights",
      image: jangadaNights,
      alt: {
        pt: "Print noturno com dois pescadores numa jangada, luar sobre o mar e o perfil da cidade ao fundo",
        en: "Night print of two fishermen on a traditional jangada raft, moonlight over the sea and the city skyline in the background",
        es: "Print nocturno con dos pescadores en una jangada, luz de luna sobre el mar y el perfil de la ciudad al fondo",
      },
    },
    {
      id: "palm-coast",
      title: "Palm Coast",
      image: palmCoast,
      alt: {
        pt: "Print com duas palmeiras azuis à beira-mar, o perfil da cidade ao longe e o sol entre nuvens",
        en: "Print with two blue palm trees by the sea, the city skyline in the distance and the sun among the clouds",
        es: "Print con dos palmeras azules junto al mar, el perfil de la ciudad a lo lejos y el sol entre nubes",
      },
    },
    {
      id: "fortaleza-by-the-sea",
      title: "Fortaleza by the Sea",
      image: fortalezaByTheSeaCover,
      alt: {
        pt: "Print com o sol sobre o mar, o perfil de Fortaleza ao longe, um quebra-mar, veleiro e barcos pequenos",
        en: "Print of the sun over the sea, Fortaleza's skyline in the distance, a breakwater, a sailboat and small boats",
        es: "Print con el sol sobre el mar, el perfil de Fortaleza a lo lejos, un rompeolas, un velero y barcos pequeños",
      },
    },
    {
      id: "fortaleza",
      title: "Fortaleza",
      image: fortaleza,
      alt: {
        pt: "Print com um longo quebra-mar sobre o mar até ao horizonte e uma pessoa a caminhar sozinha",
        en: "Print of a long breakwater stretching to the horizon over the sea, with a lone figure walking on it",
        es: "Print con un largo rompeolas sobre el mar hasta el horizonte y una persona caminando sola",
      },
    },
    {
      id: "iracema-fortaleza",
      title: "Iracema Fortaleza",
      image: iracemaFortaleza,
      alt: {
        pt: "Print com a estátua de Iracema sobre as rochas, o perfil de Fortaleza ao fundo e barcos no mar",
        en: "Print of the Iracema statue on the rocks, Fortaleza's skyline in the background and boats on the sea",
        es: "Print con la estatua de Iracema sobre las rocas, el perfil de Fortaleza al fondo y barcos en el mar",
      },
    },
    {
      id: "ceara-rock-arch",
      title: "Ceará Rock Arch",
      image: cearaRockArch,
      alt: {
        pt: "Print com um arco de rocha terracota sobre o mar e o sol entre nuvens azuis",
        en: "Print of a terracotta rock arch over the sea, with the sun among blue clouds",
        es: "Print con un arco de roca terracota sobre el mar y el sol entre nubes azules",
      },
    },
    {
      id: "ceara-cliffs",
      title: "Ceará Cliffs",
      image: cearaCliffs,
      alt: {
        pt: "Print com falésias de arenito laranja, dunas de areia, palmeiras ao longe e o mar no horizonte",
        en: "Print of orange sandstone cliffs, sand dunes, distant palm trees and the sea on the horizon",
        es: "Print con acantilados de arenisca naranja, dunas de arena, palmeras a lo lejos y el mar en el horizonte",
      },
    },
    {
      id: "tropical-lagoon",
      title: "Tropical Lagoon",
      image: tropicalLagoon,
      alt: {
        pt: "Print com uma lagoa turquesa, redes suspensas sobre a água, guarda-sóis de palha e uma palmeira",
        en: "Print of a turquoise lagoon, hammocks suspended over the water, straw beach umbrellas and a palm tree",
        es: "Print con una laguna turquesa, hamacas suspendidas sobre el agua, sombrillas de paja y una palmera",
      },
    },
    {
      id: "lencois-maranhenses",
      title: "Lençóis Maranhenses",
      image: lencoisMaranhenses,
      alt: {
        pt: "Print com as dunas de areia dos Lençóis Maranhenses e uma lagoa azul serpenteando entre elas",
        en: "Print of the Lençóis Maranhenses sand dunes with a blue lagoon winding between them",
        es: "Print con las dunas de arena de Lençóis Maranhenses y una laguna azul serpenteando entre ellas",
      },
    },
    {
      id: "arvore-da-preguica",
      title: "Árvore da Preguiça",
      image: arvoreDaPreguica,
      alt: {
        pt: "Print com a Árvore da Preguiça, o seu tronco curvado pelo vento sobre as dunas de areia",
        en: "Print of the Sloth Tree, its trunk bent by the wind over the sand dunes",
        es: "Print con el Árbol de la Pereza, su tronco curvado por el viento sobre las dunas de arena",
      },
    },
    {
      id: "ghost-crab-beach",
      title: "Ghost Crab Beach",
      image: ghostCrabBeach,
      alt: {
        pt: "Print com um pequeno caranguejo-fantasma na areia, o mar e o sol ao fundo",
        en: "Print of a little ghost crab on the sand, with the sea and the sun in the background",
        es: "Print con un pequeño cangrejo fantasma en la arena, con el mar y el sol al fondo",
      },
    },
    {
      id: "tropical-palm-leaves",
      title: "Tropical Palm Leaves",
      image: tropicalPalmLeaves,
      alt: {
        pt: "Print em close-up de folhas de palmeira azuis contra o céu com o sol e nuvens",
        en: "Close-up print of blue palm leaves against the sky with the sun and clouds",
        es: "Print en primer plano de hojas de palmera azules contra el cielo con el sol y nubes",
      },
    },
    {
      id: "sunset-sandbar",
      title: "Sunset Sandbar",
      image: sunsetSandbar,
      alt: {
        pt: "Print com pegadas na areia a seguir até ao pôr do sol e uma pipa de kitesurf no céu",
        en: "Print of footprints in the sand leading toward the sunset, with a kitesurfing kite in the sky",
        es: "Print con huellas en la arena que llevan hasta la puesta de sol y una cometa de kitesurf en el cielo",
      },
    },
    {
      id: "cocktails-by-the-sea",
      title: "Cocktails by the Sea",
      image: cocktailsByTheSea,
      alt: {
        pt: "Print com dois copos de cocktail sobre um muro de pedra à beira-mar e o sol ao fundo",
        en: "Print of two cocktail glasses on a stone ledge by the sea, with the sun in the background",
        es: "Print con dos copas de cóctel sobre un muro de piedra junto al mar y el sol al fondo",
      },
    },
    {
      id: "tropical-sunset-beach",
      title: "Tropical Sunset Beach",
      image: tropicalSunsetBeach,
      alt: {
        pt: "Print com o pôr do sol sobre o mar emoldurado por folhas de palmeira e duas figuras na água rasa",
        en: "Print of the sunset over the sea framed by palm leaves, with two figures standing in the shallow water",
        es: "Print con la puesta de sol sobre el mar enmarcada por hojas de palmera y dos figuras en el agua poco profunda",
      },
    },
    {
      id: "peaceful-sunset",
      title: "Peaceful Sunset",
      image: peacefulSunset,
      alt: {
        pt: "Print com um casal sentado em cadeiras de praia a observar o pôr do sol sobre o mar",
        en: "Print of a couple sitting in beach chairs watching the sunset over the sea",
        es: "Print con una pareja sentada en sillas de playa observando la puesta de sol sobre el mar",
      },
    },
    {
      id: "sunset-ocean",
      title: "Sunset Ocean",
      image: sunsetOcean,
      alt: {
        pt: "Print com ondas azuis e o reflexo alaranjado do pôr do sol a chegar até à praia",
        en: "Print of blue waves with the orange reflection of the sunset reaching the shore",
        es: "Print con olas azules y el reflejo anaranjado de la puesta de sol llegando hasta la playa",
      },
    },
  ],
};
