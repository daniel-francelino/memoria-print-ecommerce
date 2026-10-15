import type { Language } from "@/lib/shared/language";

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

export const homeTranslations: Record<Language, HomeTranslation> = {
  pt: {
    hero: {
      eyebrow: "arte nascida de memórias",
      titleTop: "Há memórias",
      titleBottomPre: "à espera de uma",
      titleHighlight: "parede",
      subtitle:
        "A Memoria Print transforma memórias, lugares e sensações em arte para a tua parede. Não para decorar.",
      subtitle2: "Para pertencer.",
      ctaPrimary: "Escolher a minha memória",
      ctaSecondary: "Conhecer a história",
      imageAlt:
        "Montagem de cinco prints da Memoria Print em tamanhos diferentes: uma biblioteca em tons quentes, um pôr do sol sobre o mar, um gato de óculos de sol e outras ilustrações",
      caption: "chega a casa",
    },
    markets: {
      eyebrow: "a Memoria Print nos mercados",
      heading: "Há memórias que começam com um olá.",
      text: "Nos mercados, cada print é um ponto de partida para uma conversa. Há quem reconheça um lugar, quem se lembre de alguém e quem encontre uma nova história para levar para casa.",
      invitation:
        "Passa pela nossa banca. Vê as cores de perto, sente o papel e conta-nos a tua memória.",
      caption: "entre prints e boas conversas",
      videoLabel: "Vídeo da nossa banca num mercado, com prints expostos",
      prevLabel: "Anterior",
      nextLabel: "Seguinte",
      goToLabel: "Ver imagem",
      photosAlt: [
        "O fundador da Memoria Print a arrumar prints na mesa da banca, num mercado",
        "A fundadora da Memoria Print a sorrir atrás da banca, com prints expostos sobre a mesa",
        "Banca da Memoria Print num mercado, com prints expostos em cavaletes e espalhados sobre a mesa",
        "Visitante do mercado, a sorrir, com um print emoldurado do Porto ao pôr do sol",
        "Criança vestida de princesa a segurar um print emoldurado com a frase “Seja forte e corajosa”",
        "Mão a segurar um print emoldurado de uma bola de discoteca azul com o texto Dancing Queen",
        "A fundadora da Memoria Print a mostrar um print emoldurado do Porto ao pôr do sol",
        "Visitante a mostrar dois prints: flores coloridas e fogo de artifício sobre o rio",
        "Prints de flores, lugares do Porto e frases, dispostos lado a lado sobre a mesa",
      ],
    },
    manifesto: {
      line1: "Não é sobre preencher espaço.",
      line2: "É sobre guardar tempo.",
      text: "Cada print nasce de uma memória, de um lugar, de uma sensação que merecia não ser esquecida. Escolhido com intenção. Feito para ficar.",
    },
    paths: {
      eyebrow: "dois caminhos, uma memória",
      heading: "Uma coleção já feita, ou uma memória só tua.",
      signature: {
        eyebrow: "prints autorais",
        heading: "Escolhe uma das nossas coleções.",
        text: "Três territórios já traduzidos em traço e cor: o litoral, o deserto, o artesanal. Prontos para escolher, prontos para ficar.",
        cta: "Ver a coleção",
      },
      custom: {
        eyebrow: "prints personalizados",
        heading: "Ou traz a tua própria memória.",
        text: "Uma foto, um lugar, uma sensação que só é tua. Nós traduzimo-la para a linguagem da Memoria Print.",
        cta: "Pedir o meu print",
      },
    },
    collections: {
      eyebrow: "coleções autorais",
      heading: "Cada print nasce de um lugar.",
      text: "Cada coleção captura um lugar em traço e cor. Já prontas, à espera da tua parede.",
      viewAll: "Ver o catálogo completo",
    },
    custom: {
      eyebrow: "prints personalizados",
      heading: "Como nasce um print personalizado.",
      text: "Não é um configurador. É uma conversa sobre o lugar, a memória ou a sensação que queres na parede.",
      referencesLabel: "Podes começar por qualquer coisa:",
      references: [
        "uma foto",
        "uma cor",
        "um lugar",
        "um objeto com história",
        "uma sensação difícil de explicar",
      ],
      steps: [
        {
          number: "01",
          title: "Conta-nos a tua memória",
          text: "Uma foto, um lugar, uma sensação: o que for mais teu.",
        },
        {
          number: "02",
          title: "Nós traduzimo-la",
          text: "A curadoria da Memoria Print transforma isso em traço, cor e composição.",
        },
        {
          number: "03",
          title: "Aprovas antes de finalizarmos",
          text: "Vês o print em traço e cor antes de seguir para a impressão. Ajustamos o que for preciso.",
        },
        {
          number: "04",
          title: "Chega à tua parede",
          text: "O teu print, feito à tua medida, pronto para pertencer.",
        },
      ],
      cta: "Pedir o meu print personalizado",
      ctaNote: "Sem compromisso. É só uma conversa.",
      imagesAlt: [
        "Print personalizado de um gato preto com lenço, sobre fundo axadrezado rosa e laranja",
        "Print personalizado de um casal a caminhar em direção à Torre Eiffel, em estilo pintado",
        "Print personalizado de uma gata branca fofa com laço, sobre fundo às riscas lilás e amarelo",
        "Print personalizado de um retrato pintado de uma mulher com um ramo de flores amarelas",
        "Print personalizado de um gato preto e branco com óculos de sol, sobre fundo ondulado azul e verde",
        "Print personalizado em estilo pop art de um casal a dar um beijo, sobre fundo geométrico colorido",
      ],
    },
    values: {
      eyebrow: "a marca",
      heading: "Escolher o que está nas tuas paredes é escolher o que queres lembrar.",
      items: [
        {
          title: "Memória como matéria-prima",
          text: "Nada nasce de tendências. Cada peça nasce de um lugar real, de algo sentido.",
        },
        {
          title: "Minimalismo afetivo",
          text: "Menos elementos, mais sentimento. O que fica, pesa mais.",
        },
        {
          title: "Slow living",
          text: "Contra a decoração descartável. Feito para durar: visual, emocional e fisicamente.",
        },
      ],
    },
    story: {
      eyebrow: "a nossa história",
      heading: "Nasceu de uma vontade simples: a de não deixar escapar certas sensações.",
      paragraphs: [
        "Começámos em Fortaleza/CE, no início da pandemia, com o Viagem no Quadro: quadros personalizados, feitos por encomenda, cada um nascido de uma memória que alguém nos confiava.",
        "Já a viver no Porto, algo nos continuava a chamar para cá: para a arte, para a criatividade. Recomeçamos o caminho, com um novo olhar, mais maturidade e novas expectativas.",
        "A Memoria Print nasceu para transformar esses momentos em arte. Não para os reproduzir, mas para os eternizar numa linguagem que qualquer pessoa, em qualquer casa do mundo, possa sentir na parede.",
        "Cada peça começa nalgum lugar impreciso: uma referência encontrada, uma textura testada, a sugestão de uma ferramenta nova. Isso nunca é o que interessa. O que interessa é o que fica depois de escolher, de recusar, de ajustar traço a traço até a imagem deixar de ser de qualquer pessoa. É esse cuidado que faz um print pertencer à Memoria Print.",
      ],
      imageAlt:
        "À esquerda, os dois fundadores de máscara, abraçados, com mochilas às costas, nos tempos da pandemia. À direita, os dois sorridentes na sua banca num mercado do Porto, rodeados de prints",
      captionThen: "Fortaleza, 2020",
      captionNow: "Porto, 2026",
    },
    quote: "Cada parede tem uma história à espera de ser contada.",
    finalCta: {
      heading1: "A tua parede",
      heading2: "está à tua espera.",
      text: "Uma das nossas coleções, ou a tua própria memória: a escolha é tua.",
      ctaSignature: "Ver prints",
      ctaCustom: "Pedir um print personalizado",
    },
  },
  en: {
    hero: {
      eyebrow: "art born from memories",
      titleTop: "There are memories",
      titleBottomPre: "waiting for a",
      titleHighlight: "wall",
      subtitle:
        "Memoria Print turns memories, places and feelings into art for your wall. Not to decorate.",
      subtitle2: "To belong.",
      ctaPrimary: "Choose my memory",
      ctaSecondary: "Discover our story",
      imageAlt:
        "Collage of five Memoria Print artworks in different sizes: a warm-toned library, a sunset over the sea, a cat in sunglasses and other illustrations",
      caption: "coming home",
    },
    markets: {
      eyebrow: "Memoria Print at the markets",
      heading: "Some memories begin with a hello.",
      text: "At the markets, every print starts a conversation. Someone recognises a place, someone thinks of a loved one, and someone finds a new story to take home.",
      invitation:
        "Come by our stall. See the colours up close, feel the paper and tell us your memory.",
      caption: "prints and good conversations",
      videoLabel: "Video of our stall at a market, with prints on display",
      prevLabel: "Previous",
      nextLabel: "Next",
      goToLabel: "View image",
      photosAlt: [
        "Memoria Print's founder arranging prints on the stall table at a market",
        "Memoria Print's founder smiling behind the stall, with prints displayed on the table",
        "Memoria Print stall at a market, with prints displayed on easels and laid out on the table",
        "A smiling market visitor holding a framed print of Porto at sunset",
        "A child dressed as a princess holding a framed print that reads “Be strong and brave”",
        "A hand holding a framed print of a blue disco ball with the text Dancing Queen",
        "Memoria Print's founder showing a framed print of Porto at sunset",
        "A visitor showing two prints: colourful flowers and fireworks over the river",
        "Prints of flowers, places in Porto and phrases, laid side by side on the table",
      ],
    },
    manifesto: {
      line1: "It's not about filling space.",
      line2: "It's about keeping time.",
      text: "Every print is born from a memory, a place, a feeling that deserved not to be forgotten. Chosen with intention. Made to stay.",
    },
    paths: {
      eyebrow: "two paths, one memory",
      heading: "A collection already made, or a memory that's only yours.",
      signature: {
        eyebrow: "signature prints",
        heading: "Choose one of our collections.",
        text: "Three territories already translated into line and colour: the coast, the desert, the handmade. Ready to choose, ready to stay.",
        cta: "See the collection",
      },
      custom: {
        eyebrow: "custom prints",
        heading: "Or bring your own memory.",
        text: "A photo, a place, a feeling that's only yours. We translate it into the language of Memoria Print.",
        cta: "Request my print",
      },
    },
    collections: {
      eyebrow: "signature collections",
      heading: "Every print is born from a place.",
      text: "Every collection captures a place in line and colour. Already made, waiting for your wall.",
      viewAll: "See the full catalogue",
    },
    custom: {
      eyebrow: "custom prints",
      heading: "How a custom print comes to life.",
      text: "It's not a configurator. It's a conversation about the place, the memory or the feeling you want on your wall.",
      referencesLabel: "You can start with anything:",
      references: [
        "a photo",
        "a colour",
        "a place",
        "an object with history",
        "a feeling that's hard to explain",
      ],
      steps: [
        {
          number: "01",
          title: "Tell us your memory",
          text: "A photo, a place, a feeling: whatever is most yours.",
        },
        {
          number: "02",
          title: "We translate it",
          text: "Memoria Print's curation turns it into line, colour and composition.",
        },
        {
          number: "03",
          title: "You approve before we finalise",
          text: "You'll see the print in line and colour before it goes to print. We adjust whatever's needed.",
        },
        {
          number: "04",
          title: "It arrives at your wall",
          text: "Your print, made just for you, ready to belong.",
        },
      ],
      cta: "Request my custom print",
      ctaNote: "No commitment. It's just a conversation.",
      imagesAlt: [
        "Custom pet portrait print of a black cat with a bandana, on a pink and orange checkered background",
        "Custom painted print of a couple walking towards the Eiffel Tower",
        "Custom pet portrait print of a fluffy white cat with a bow, on a lilac and yellow striped background",
        "Custom painted portrait print of a woman holding a bouquet of yellow flowers",
        "Custom pet portrait print of a black and white cat wearing sunglasses, on a blue and green wavy background",
        "Custom pop-art style print of a couple kissing, on a colourful geometric background",
      ],
    },
    values: {
      eyebrow: "the brand",
      heading: "Choosing what's on your walls is choosing what you want to remember.",
      items: [
        {
          title: "Memory as raw material",
          text: "Nothing here is born from trends. Every piece is born from a real place, from something felt.",
        },
        {
          title: "Emotional minimalism",
          text: "Fewer elements, more feeling. What remains, weighs more.",
        },
        {
          title: "Slow living",
          text: "Against disposable decor. Made to last: visually, emotionally and physically.",
        },
      ],
    },
    story: {
      eyebrow: "our story",
      heading: "It was born from a simple wish: not to let certain feelings slip away.",
      paragraphs: [
        "We began in Fortaleza/CE, at the start of the pandemic, with Viagem no Quadro: custom framed pieces made to order, each one born from a memory someone trusted us with.",
        "Once in Porto, something kept calling us back: to art, to creativity. We are starting our path again, with a new outlook, more maturity and new expectations.",
        "Memoria Print was born to turn those moments into art. Not to reproduce them, but to make them lasting, in a language that anyone, in any home in the world, can feel on their wall.",
        "Every piece starts somewhere imprecise: a reference we found, a texture we tried, a suggestion from some new tool. That's never what matters. What matters is what's left after choosing, rejecting, adjusting line by line, until the image stops belonging to anyone else. It's that care that makes a print belong to Memoria Print.",
      ],
      imageAlt:
        "On the left, the two founders in face masks, hugging with backpacks on, during the pandemic. On the right, the two of them smiling at their stall in a Porto market, surrounded by prints",
      captionThen: "Fortaleza, 2020",
      captionNow: "Porto, 2026",
    },
    quote: "Every wall has a story waiting to be told.",
    finalCta: {
      heading1: "Your wall",
      heading2: "is waiting for you.",
      text: "One of our collections, or your own memory: the choice is yours.",
      ctaSignature: "See prints",
      ctaCustom: "Request a custom print",
    },
  },
  es: {
    hero: {
      eyebrow: "arte nacido de recuerdos",
      titleTop: "Hay recuerdos",
      titleBottomPre: "esperando una",
      titleHighlight: "pared",
      subtitle:
        "Memoria Print transforma recuerdos, lugares y sensaciones en arte para tu pared. No para decorar.",
      subtitle2: "Para pertenecer.",
      ctaPrimary: "Elegir mi recuerdo",
      ctaSecondary: "Conocer la historia",
      imageAlt:
        "Montaje de cinco láminas de Memoria Print en distintos tamaños: una biblioteca en tonos cálidos, un atardecer sobre el mar, un gato con gafas de sol y otras ilustraciones",
      caption: "llegar a casa",
    },
    markets: {
      eyebrow: "Memoria Print en los mercados",
      heading: "Hay recuerdos que empiezan con un hola.",
      text: "En los mercados, cada lámina es el inicio de una conversación. Hay quien reconoce un lugar, quien se acuerda de alguien y quien encuentra una nueva historia para llevarse a casa.",
      invitation:
        "Acércate a nuestro puesto. Mira los colores de cerca, siente el papel y cuéntanos tu recuerdo.",
      caption: "entre láminas y buenas conversaciones",
      videoLabel: "Vídeo de nuestro puesto en un mercado, con láminas expuestas",
      prevLabel: "Anterior",
      nextLabel: "Siguiente",
      goToLabel: "Ver imagen",
      photosAlt: [
        "El fundador de Memoria Print colocando láminas en la mesa del puesto, en un mercado",
        "La fundadora de Memoria Print sonriendo detrás del puesto, con láminas expuestas sobre la mesa",
        "Puesto de Memoria Print en un mercado, con láminas expuestas en caballetes y sobre la mesa",
        "Visitante del mercado, sonriendo, con una lámina enmarcada de Oporto al atardecer",
        "Niña disfrazada de princesa sosteniendo una lámina enmarcada con la frase “Sé fuerte y valiente”",
        "Una mano sosteniendo una lámina enmarcada de una bola de discoteca azul con el texto Dancing Queen",
        "La fundadora de Memoria Print mostrando una lámina enmarcada de Oporto al atardecer",
        "Visitante mostrando dos láminas: flores de colores y fuegos artificiales sobre el río",
        "Láminas de flores, lugares de Oporto y frases, dispuestas una junto a otra sobre la mesa",
      ],
    },
    manifesto: {
      line1: "No es sobre llenar espacio.",
      line2: "Es sobre guardar tiempo.",
      text: "Cada print nace de un recuerdo, de un lugar, de una sensación que merecía no ser olvidada. Elegido con intención. Hecho para quedarse.",
    },
    paths: {
      eyebrow: "dos caminos, un recuerdo",
      heading: "Una colección ya hecha, o un recuerdo que solo es tuyo.",
      signature: {
        eyebrow: "prints de autor",
        heading: "Elige una de nuestras colecciones.",
        text: "Tres territorios ya traducidos en trazo y color: el litoral, el desierto, lo artesanal. Listos para elegir, listos para quedarse.",
        cta: "Ver la colección",
      },
      custom: {
        eyebrow: "prints personalizados",
        heading: "O trae tu propio recuerdo.",
        text: "Una foto, un lugar, una sensación que solo es tuya. Nosotros la traducimos al lenguaje de Memoria Print.",
        cta: "Pedir mi print",
      },
    },
    collections: {
      eyebrow: "colecciones de autor",
      heading: "Cada print nace de un lugar.",
      text: "Cada colección captura un lugar en trazo y color. Ya listas, esperando tu pared.",
      viewAll: "Ver el catálogo completo",
    },
    custom: {
      eyebrow: "prints personalizados",
      heading: "Cómo nace un print personalizado.",
      text: "No es un configurador. Es una conversación sobre el lugar, el recuerdo o la sensación que quieres en tu pared.",
      referencesLabel: "Puedes empezar por cualquier cosa:",
      references: [
        "una foto",
        "un color",
        "un lugar",
        "un objeto con historia",
        "una sensación difícil de explicar",
      ],
      steps: [
        {
          number: "01",
          title: "Cuéntanos tu recuerdo",
          text: "Una foto, un lugar, una sensación: lo que sea más tuyo.",
        },
        {
          number: "02",
          title: "Nosotros lo traducimos",
          text: "La curaduría de Memoria Print lo transforma en trazo, color y composición.",
        },
        {
          number: "03",
          title: "Apruebas antes de finalizar",
          text: "Ves el print en trazo y color antes de pasar a la impresión. Ajustamos lo que haga falta.",
        },
        {
          number: "04",
          title: "Llega a tu pared",
          text: "Tu print, hecho a tu medida, listo para pertenecer.",
        },
      ],
      cta: "Pedir mi print personalizado",
      ctaNote: "Sin compromiso. Es solo una conversación.",
      imagesAlt: [
        "Print personalizado de un gato negro con pañuelo, sobre fondo a cuadros rosa y naranja",
        "Print personalizado de una pareja caminando hacia la Torre Eiffel, en estilo pintado",
        "Print personalizado de una gata blanca esponjosa con lazo, sobre fondo de rayas lila y amarillo",
        "Print personalizado de un retrato pintado de una mujer con un ramo de flores amarillas",
        "Print personalizado de un gato blanco y negro con gafas de sol, sobre fondo ondulado azul y verde",
        "Print personalizado en estilo pop art de una pareja besándose, sobre fondo geométrico colorido",
      ],
    },
    values: {
      eyebrow: "la marca",
      heading: "Elegir lo que hay en tus paredes es elegir lo que quieres recordar.",
      items: [
        {
          title: "La memoria como materia prima",
          text: "Nada nace de tendencias. Cada pieza nace de un lugar real, de algo sentido.",
        },
        {
          title: "Minimalismo afectivo",
          text: "Menos elementos, más sentimiento. Lo que queda, pesa más.",
        },
        {
          title: "Slow living",
          text: "Contra la decoración desechable. Hecho para durar: visual, emocional y físicamente.",
        },
      ],
    },
    story: {
      eyebrow: "nuestra historia",
      heading: "Nació de un deseo simple: el de no dejar escapar ciertas sensaciones.",
      paragraphs: [
        "Empezamos en Fortaleza/CE, al comienzo de la pandemia, con Viagem no Quadro: cuadros personalizados, hechos por encargo, cada uno nacido de un recuerdo que alguien nos confiaba.",
        "Ya en Oporto, algo seguía llamándonos de vuelta: al arte, a la creatividad. Retomamos el camino, con una mirada nueva, más madurez y nuevas expectativas.",
        "Memoria Print nació para transformar esos momentos en arte. No para reproducirlos, sino para eternizarlos en un lenguaje que cualquier persona, en cualquier casa del mundo, pueda sentir en la pared.",
        "Cada pieza empieza en algún lugar impreciso: una referencia encontrada, una textura probada, la sugerencia de una herramienta nueva. Eso nunca es lo que importa. Lo que importa es lo que queda después de elegir, de rechazar, de ajustar trazo a trazo, hasta que la imagen deja de pertenecer a cualquier otra persona. Es ese cuidado lo que hace que un print pertenezca a Memoria Print.",
      ],
      imageAlt:
        "A la izquierda, los dos fundadores con mascarilla, abrazados y con mochilas, en tiempos de pandemia. A la derecha, los dos sonriendo en su puesto en un mercado de Oporto, rodeados de láminas",
      captionThen: "Fortaleza, 2020",
      captionNow: "Oporto, 2026",
    },
    quote: "Cada pared tiene una historia esperando ser contada.",
    finalCta: {
      heading1: "Tu pared",
      heading2: "te está esperando.",
      text: "Una de nuestras colecciones, o tu propio recuerdo: la elección es tuya.",
      ctaSignature: "Ver prints",
      ctaCustom: "Pedir un print personalizado",
    },
  },
};
