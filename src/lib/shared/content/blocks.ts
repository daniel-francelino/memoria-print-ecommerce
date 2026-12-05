import { z } from "zod";
import { linkSchema, type Link } from "./link";
import {
  type SystemKey,
  ACCENTS,
  SUPPORTED_LANGUAGES,
  type Accent,
  type Language,
  type Translatable,
} from "./types";
import {
  richIn,
  richTranslatableSchema,
  docImages,
  docLinks,
  docText,
  emptyRich,
  type RichTranslatable,
} from "./richtext";
import type { LayoutRegion } from "@/lib/shared/content/types";
import { BENEFIT_ICON_OPTIONS } from "./benefit-icons";

export type TextField = {
  key: string;
  label: string;
  kind: "text" | "long";
  max: number;
  hint?: string;
  optional?: boolean;
};

export type LinkField = {
  key: string;
  label: string;
  kind: "link";
  hint?: string;
  optional?: boolean;
};

export type ToggleField = {
  key: string;
  label: string;
  kind: "toggle";
  default: boolean;
  hint?: string;
};

export type NumberField = {
  key: string;
  label: string;
  kind: "number";
  min: number;
  max: number;
  default: number;
  hint?: string;
};

export type MenuField = {
  key: string;
  label: string;
  kind: "menuRef";
  hint?: string;
  optional?: boolean;
};

export type RichTextField = {
  key: string;
  label: string;
  kind: "richText";
  max: number;
  hint?: string;
  optional?: boolean;
};

export type ImageField = {
  key: string;
  label: string;
  kind: "image";
  hint?: string;
  required?: boolean;
};

export type ChoiceField = {
  key: string;
  label: string;
  kind: "choice";
  options: readonly { value: string; label: string }[];
  hint?: string;
};

export type LeafField = TextField | LinkField | ImageField | ToggleField | ChoiceField | MenuField;

export type GroupField = { key: string; label: string; kind: "group"; fields: LeafField[] };

export type ListField = {
  key: string;
  label: string;
  kind: "list";
  itemLabel: string;
  itemKind: "text" | "long";
  max: number;
  min: number;
  maxItems: number;
  hint?: string;
};

export type ItemsField = {
  key: string;
  label: string;
  kind: "items";
  itemLabel: string;
  fields: LeafField[];
  min: number;
  maxItems: number;
  hint?: string;
};

export type SlotsField = {
  key: string;
  altKey: string;
  label: string;
  kind: "slots";
  itemLabel: string;
  count: number;
  altMax: number;
  hint?: string;
};

export type GalleryField = {
  key: string;
  label: string;
  kind: "gallery";
  itemLabel: string;
  min: number;
  maxItems: number;
  altMax: number;
  hint?: string;
};

export type ProductsField = {
  key: string;
  label: string;
  kind: "products";
  max: number;
  hint?: string;
};

export type FieldDef =
  | LeafField
  | ProductsField
  | GroupField
  | ListField
  | ItemsField
  | SlotsField
  | GalleryField
  | RichTextField
  | NumberField;

export type ImageRef = { versionId: string };

export type ComponentRegion = "page" | LayoutRegion;

export type ComponentCategory =
  "abertura" | "texto" | "imagem" | "colecao" | "convite" | "outros" | "cabecalho" | "rodape";

export const COMPONENT_CATEGORIES: Record<ComponentCategory, string> = {
  abertura: "Abertura",
  texto: "Texto",
  imagem: "Imagem",
  colecao: "Coleções e feiras",
  convite: "Convites e botões",
  outros: "Outros",
  cabecalho: "Cabeçalhos",
  rodape: "Rodapés",
};

export type AppearanceOptions = { background?: boolean; spacing?: boolean; accent?: boolean };

export type BlockDef = {
  type: string;
  region: ComponentRegion;
  category: ComponentCategory;
  label: string;
  description: string;
  schemaVersion: number;
  fields: FieldDef[];
  appearance?: AppearanceOptions;
  singleton?: boolean;
  requiredOn?: SystemKey[];
};

const text = (key: string, label: string, max: number, hint?: string): TextField => ({
  key,
  label,
  kind: "text",
  max,
  ...(hint ? { hint } : {}),
});
const long = (key: string, label: string, max: number, hint?: string): TextField => ({
  key,
  label,
  kind: "long",
  max,
  ...(hint ? { hint } : {}),
});
const optional = (field: TextField): TextField => ({ ...field, optional: true });
const link = (key: string, label: string, hint?: string): LinkField => ({
  key,
  label,
  kind: "link",
  optional: true,
  ...(hint ? { hint } : {}),
});
const requiredLink = (key: string, label: string, hint?: string): LinkField => ({
  key,
  label,
  kind: "link",
  ...(hint ? { hint } : {}),
});
const toggle = (key: string, label: string, def: boolean, hint?: string): ToggleField => ({
  key,
  label,
  kind: "toggle",
  default: def,
  ...(hint ? { hint } : {}),
});

const BG_ALL: AppearanceOptions = { background: true, spacing: true };

export const COMPONENTS = [
  {
    type: "hero",
    region: "page",
    category: "abertura",
    schemaVersion: 1,
    label: "Abertura",
    description: "Primeira secção: título, subtítulo, botões e colagem de prints.",
    singleton: true,
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita de cima", 60),
      text("titleTop", "Título — linha 1", 40),
      text("titleBottomPre", "Título — linha 2", 40),
      text("titleHighlight", "Palavra destacada", 30, "Aparece sublinhada no fim da linha 2."),
      long("subtitle", "Subtítulo", 220),
      text("subtitle2", "Frase de fecho", 60),
      text("ctaPrimary", "Botão principal", 40),
      link("ctaPrimaryLink", "Destino do botão principal"),
      optional(text("ctaSecondary", "Botão secundário", 40)),
      link("ctaSecondaryLink", "Destino do botão secundário"),
      long("imageAlt", "Texto alternativo da colagem", 300),
      {
        key: "collage",
        label: "Prints da colagem",
        kind: "items",
        itemLabel: "Print",
        fields: [{ key: "image", label: "Imagem", kind: "image", required: true }],
        min: 0,
        maxItems: 5,
        hint: "Até cinco imagens da biblioteca. Sem nenhuma, a colagem usa prints do catálogo, sorteados a cada visita.",
      },
      toggle(
        "collageShuffle",
        "Sortear a posição dos prints a cada visita",
        false,
        "Só vale para os prints escolhidos acima.",
      ),
      text("caption", "Legenda manuscrita", 40),
    ],
  },
  {
    type: "benefits",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Faixa de benefícios",
    description:
      "Até quatro destaques em linha, cada um com ícone, título curto e uma frase de apoio.",
    appearance: BG_ALL,
    fields: [
      {
        key: "items",
        label: "Benefícios",
        kind: "items",
        itemLabel: "Benefício",
        fields: [
          {
            key: "icon",
            label: "Ícone",
            kind: "choice",
            options: BENEFIT_ICON_OPTIONS,
          },
          text("title", "Título", 40, "Escreva apenas o que o negócio cumpre."),
          text("text", "Frase de apoio", 80),
        ],
        min: 1,
        maxItems: 4,
        hint: "Prazos ou envio grátis só depois de confirmados.",
      },
    ],
  },
  {
    type: "newsletter",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Newsletter",
    description:
      "Formulário de inscrição com e-mail e consentimento. O texto de consentimento é fixo e versionado.",
    appearance: BG_ALL,
    fields: [
      text("title", "Título", 80),
      long("text", "Texto", 220, "Não prometa frequência nem tipo de conteúdo."),
      text("buttonLabel", "Botão", 30),
      long("successText", "Mensagem de sucesso", 160, "Igual para email novo ou já registado."),
      long("errorText", "Mensagem de erro", 160),
      long("tooManyText", "Mensagem de muitas tentativas", 160),
    ],
  },
  {
    type: "steps",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Passos",
    description:
      "Três ou quatro passos numerados, cada um com ícone, título e texto, sob um título centrado.",
    appearance: BG_ALL,
    fields: [
      optional(text("eyebrow", "Frase manuscrita", 60)),
      text("heading", "Título", 120),
      {
        key: "items",
        label: "Passos",
        kind: "items",
        itemLabel: "Passo",
        fields: [text("title", "Título", 60), long("text", "Texto", 160)],
        min: 3,
        maxItems: 4,
        hint: "A numeração é automática. Não prometa prazos que ainda não estejam confirmados.",
      },
    ],
  },
  {
    type: "manifesto",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Manifesto",
    description: "Duas linhas de impacto e um parágrafo.",
    appearance: BG_ALL,
    fields: [
      text("line1", "Linha 1", 80),
      text("line2", "Linha 2", 80),
      long("text", "Texto", 400),
    ],
  },
  {
    type: "paths",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Caminhos",
    description: "Os dois caminhos: coleções autorais e print personalizado.",
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      {
        key: "signature",
        label: "Cartão «prints autorais»",
        kind: "group",
        fields: [
          text("eyebrow", "Frase manuscrita", 60),
          text("heading", "Título", 100),
          long("text", "Texto", 300),
          text("cta", "Botão", 40),
        ],
      },
      link("signatureLink", "Destino do botão do cartão «prints autorais»"),
      {
        key: "custom",
        label: "Cartão «prints personalizados»",
        kind: "group",
        fields: [
          text("eyebrow", "Frase manuscrita", 60),
          text("heading", "Título", 100),
          long("text", "Texto", 300),
          text("cta", "Botão", 40),
        ],
      },
      link("customLink", "Destino do botão do cartão «prints personalizados»"),
    ],
  },
  {
    type: "collections",
    region: "page",
    category: "colecao",
    schemaVersion: 1,
    label: "Coleções",
    description: "Apresentação das coleções, com prints em destaque ou sorteados do catálogo.",
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      long("text", "Texto", 300),
      {
        key: "featured",
        label: "Produtos em destaque",
        kind: "products",
        max: 8,
        hint: "Até oito produtos da montra, pela ordem em que aparecem. Sem nenhum, a secção mostra prints sorteados do catálogo.",
      },
      text("viewAll", "Texto do link «ver tudo»", 40),
      link("viewAllLink", "Destino do link «ver tudo»"),
      optional(
        text(
          "printCta",
          "Botão de cada print",
          40,
          "A mensagem de WhatsApp vem das Configurações.",
        ),
      ),
      text("closeLabel", "Fechar imagem ampliada", 20),
    ],
  },
  {
    type: "productRow",
    region: "page",
    category: "colecao",
    schemaVersion: 1,
    label: "Fila de prints",
    description:
      "Uma fila de prints com adicionar à sacola. Só aparece quando a loja está aberta num mercado.",
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      {
        key: "products",
        label: "Prints",
        kind: "products",
        max: 8,
        hint: "Até oito prints da montra. Sem nenhum, a fila mostra os prints em destaque.",
      },
      text("viewAll", "Texto do link «ver todos»", 40),
      link("viewAllLink", "Destino do link «ver todos»"),
    ],
  },
  {
    type: "collectionGrid",
    region: "page",
    category: "colecao",
    schemaVersion: 1,
    label: "Grelha de coleções",
    description:
      "As coleções publicadas, com capa e nome, a levar à página de cada coleção. Só aparece quando a loja está aberta num mercado.",
    appearance: { spacing: true },
    fields: [
      optional(text("eyebrow", "Frase manuscrita", 60)),
      text("heading", "Título", 120),
      optional(long("text", "Texto", 300)),
    ],
  },
  {
    type: "custom",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Personalizado",
    description: "Como nasce um print personalizado: referências, passos e exemplos.",
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      long("text", "Texto", 400),
      text("referencesLabel", "Introdução das referências", 60),
      {
        key: "references",
        label: "Referências",
        kind: "list",
        itemLabel: "Referência",
        itemKind: "text",
        max: 50,
        min: 1,
        maxItems: 8,
      },
      {
        key: "steps",
        label: "Passos",
        kind: "items",
        itemLabel: "Passo",
        fields: [text("title", "Título", 60), long("text", "Texto", 200)],
        min: 4,
        maxItems: 4,
        hint: "Sempre quatro passos (cada um tem o seu desenho no site).",
      },
      text("cta", "Botão", 50),
      link("ctaLink", "Destino do botão"),
      text("ctaNote", "Nota sob o botão", 80),
      {
        key: "images",
        altKey: "imagesAlt",
        label: "Imagens de exemplo",
        kind: "slots",
        itemLabel: "Imagem",
        count: 6,
        altMax: 300,
        hint: "Seis imagens, pela ordem do carrossel.",
      },
    ],
  },
  {
    type: "markets",
    region: "page",
    category: "imagem",
    schemaVersion: 1,
    label: "Feiras",
    description: "A marca nos mercados: texto, convite e galeria de fotos e vídeo.",
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      long("text", "Texto", 400),
      long("invitation", "Convite", 300),
      text("caption", "Legenda manuscrita", 60),
      text("videoLabel", "Descrição do vídeo para acessibilidade", 120),
      text("prevLabel", "Botão «anterior» para acessibilidade", 20),
      text("nextLabel", "Botão «seguinte» para acessibilidade", 20),
      text("goToLabel", "Botão «ver imagem» para acessibilidade", 30),
      {
        key: "photos",
        altKey: "photosAlt",
        label: "Fotos da galeria",
        kind: "slots",
        itemLabel: "Foto",
        count: 9,
        altMax: 300,
        hint: "Nove fotos, pela ordem da galeria (o vídeo continua o mesmo).",
      },
    ],
  },
  {
    type: "values",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Valores",
    description: "A marca: três valores, cada um com o seu desenho.",
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 160),
      {
        key: "items",
        label: "Valores",
        kind: "items",
        itemLabel: "Valor",
        fields: [text("title", "Título", 60), long("text", "Texto", 200)],
        min: 3,
        maxItems: 3,
        hint: "Sempre três (sol, folha e onda, por esta ordem).",
      },
    ],
  },
  {
    type: "story",
    region: "page",
    category: "imagem",
    schemaVersion: 1,
    label: "História",
    description: "A história da marca, com as fotografias de então e de agora.",
    appearance: { spacing: true },
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 160),
      {
        key: "paragraphs",
        label: "Parágrafos",
        kind: "list",
        itemLabel: "Parágrafo",
        itemKind: "long",
        max: 700,
        min: 1,
        maxItems: 6,
      },
      {
        key: "imageThen",
        label: "Fotografia «então»",
        kind: "image",
      },
      {
        key: "imageNow",
        label: "Fotografia «agora»",
        kind: "image",
      },
      long("imageAlt", "Texto alternativo das fotografias", 300),
      text("captionThen", "Legenda «então»", 40),
      text("captionNow", "Legenda «agora»", 40),
    ],
  },
  {
    type: "quote",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Citação",
    description: "Uma frase em destaque.",
    appearance: BG_ALL,
    fields: [long("quote", "Citação", 200)],
  },
  {
    type: "finalCta",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Convite final",
    description: "Fecho da página com os dois botões.",
    appearance: { spacing: true },
    fields: [
      text("heading1", "Título — linha 1", 60),
      text("heading2", "Título — linha 2", 60),
      long("text", "Texto", 300),
      text("ctaSignature", "Botão «coleções»", 40),
      link("ctaSignatureLink", "Destino do botão «coleções»"),
      text("ctaCustom", "Botão «personalizado»", 50),
      link("ctaCustomLink", "Destino do botão «personalizado»"),
    ],
  },
  {
    type: "catalogHeader",
    region: "page",
    category: "colecao",
    schemaVersion: 1,
    label: "Catálogo: cabeçalho, pesquisa e prints",
    description:
      "Topo do catálogo, caixa de pesquisa, filtros, a grelha de prints e a mensagem sem resultados.",
    singleton: true,
    requiredOn: ["catalog"],
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 80),
      long("text", "Texto", 400),
      text("searchLabel", "Rótulo da pesquisa", 40),
      text("searchPlaceholder", "Exemplo na caixa de pesquisa", 60),
      text("filterAllLabel", "Filtro «todas»", 20),
      long("noResults", "Sem resultados", 300),
      text("printCta", "Botão de cada print", 40, "A mensagem de WhatsApp vem das Configurações."),
      text("closeLabel", "Fechar imagem ampliada", 20),
    ],
  },
  {
    type: "catalogCustom",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Convite ao personalizado",
    description: "Caixa no fim do catálogo, para quem não encontrou o que procurava.",
    appearance: { spacing: true },
    fields: [
      text("heading", "Título", 80),
      long("text", "Texto", 300),
      text("cta", "Botão", 50),
      link("ctaLink", "Destino do botão"),
    ],
  },
  {
    type: "textSection",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Texto",
    description: "Um título e parágrafos, com uma frase manuscrita opcional por cima.",
    appearance: BG_ALL,
    fields: [
      optional(text("eyebrow", "Frase manuscrita", 60)),
      text("heading", "Título", 120),
      {
        key: "paragraphs",
        label: "Parágrafos",
        kind: "list",
        itemLabel: "Parágrafo",
        itemKind: "long",
        max: 1200,
        min: 1,
        maxItems: 8,
      },
    ],
  },
  {
    type: "richText",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Texto formatado",
    description:
      "Texto livre com títulos, listas, citações, links, destaques e imagens da biblioteca.",
    appearance: BG_ALL,
    fields: [
      optional(text("eyebrow", "Frase manuscrita", 60)),
      {
        key: "width",
        label: "Largura do texto",
        kind: "choice",
        options: [
          { value: "narrow", label: "Estreita, para leitura" },
          { value: "wide", label: "Larga" },
        ],
      },
      { key: "body", label: "Texto", kind: "richText", max: 20000 },
    ],
  },
  {
    type: "imageText",
    region: "page",
    category: "imagem",
    schemaVersion: 1,
    label: "Imagem e texto",
    description: "Uma imagem ao lado de um título e um texto.",
    appearance: BG_ALL,
    fields: [
      { key: "image", label: "Imagem", kind: "image", required: true },
      long("alt", "Texto alternativo da imagem", 300, "Descreva a imagem para quem não a vê."),
      text("heading", "Título", 120),
      long("text", "Texto", 1200),
      {
        key: "side",
        label: "Posição da imagem",
        kind: "choice",
        options: [
          { value: "left", label: "À esquerda do texto" },
          { value: "right", label: "À direita do texto" },
        ],
        hint: "No celular a imagem fica sempre por cima.",
      },
    ],
  },
  {
    type: "gallery",
    region: "page",
    category: "imagem",
    schemaVersion: 1,
    label: "Galeria",
    description: "Várias imagens em grelha, com um título opcional.",
    appearance: BG_ALL,
    fields: [
      optional(text("heading", "Título", 120)),
      {
        key: "images",
        label: "Imagens",
        kind: "gallery",
        itemLabel: "Imagem",
        min: 1,
        maxItems: 12,
        altMax: 300,
      },
    ],
  },
  {
    type: "cardsGrid",
    region: "page",
    category: "imagem",
    schemaVersion: 1,
    label: "Cartões",
    description: "Uma grelha de cartões, cada um com imagem, título, texto e link.",
    appearance: { background: true, spacing: true, accent: true },
    fields: [
      optional(text("heading", "Título", 120)),
      {
        key: "columns",
        label: "Colunas",
        kind: "choice",
        options: [
          { value: "2", label: "Duas" },
          { value: "3", label: "Três" },
          { value: "4", label: "Quatro" },
        ],
        hint: "No celular os cartões ficam sempre em uma ou duas colunas.",
      },
      {
        key: "cards",
        label: "Cartões",
        kind: "items",
        itemLabel: "Cartão",
        min: 1,
        maxItems: 12,
        fields: [
          { key: "image", label: "Imagem", kind: "image" },
          optional(text("imageAlt", "Texto alternativo da imagem", 200)),
          text("title", "Título", 80),
          optional(long("text", "Texto", 300)),
          link("link", "Destino do cartão"),
        ],
      },
    ],
  },
  {
    type: "invite",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Convite",
    description: "Um convite com um botão para onde quiser.",
    appearance: { background: true, spacing: true, accent: true },
    fields: [
      text("heading", "Título", 120),
      optional(long("text", "Texto", 400)),
      text("button", "Botão", 40),
      requiredLink("link", "Destino do botão", "Uma página, uma secção, o WhatsApp, um email…"),
    ],
  },
  {
    type: "contactBlock",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Contacto",
    description: "Uma frase de convite e os canais de contacto da marca (vêm das Configurações).",
    appearance: BG_ALL,
    fields: [
      text("heading", "Título", 120),
      optional(long("text", "Texto", 400)),
      toggle("showWhatsapp", "Mostrar o WhatsApp", true),
      toggle("showEmail", "Mostrar o email", true),
      toggle("showInstagram", "Mostrar o Instagram", true),
    ],
  },
  {
    type: "customRequestForm",
    region: "page",
    category: "convite",
    schemaVersion: 1,
    label: "Formulário de pedido personalizado",
    description:
      "Quem visita conta a memória e deixa o contato; o pedido chega a Site › Pedidos de personalizado.",
    appearance: BG_ALL,
    singleton: true,
    fields: [
      text("heading", "Título", 120),
      optional(long("text", "Texto", 400)),
      optional(text("button", "Texto do botão de enviar", 40, "Em branco: «Enviar pedido».")),
      optional(
        long(
          "success",
          "Mensagem depois de enviar",
          300,
          "Em branco: uma mensagem de agradecimento padrão.",
        ),
      ),
    ],
  },
  {
    type: "faq",
    region: "page",
    category: "texto",
    schemaVersion: 1,
    label: "Perguntas frequentes",
    description: "Perguntas e respostas, que abrem ao tocar.",
    appearance: BG_ALL,
    fields: [
      text("heading", "Título", 120),
      {
        key: "items",
        label: "Perguntas",
        kind: "items",
        itemLabel: "Pergunta",
        fields: [text("question", "Pergunta", 160), long("answer", "Resposta", 800)],
        min: 1,
        maxItems: 15,
      },
    ],
  },
  {
    type: "fairs",
    region: "page",
    category: "colecao",
    schemaVersion: 1,
    label: "Próximas feiras",
    description: "As edições da agenda marcadas como visíveis no site, com datas e local.",
    appearance: BG_ALL,
    fields: [
      text("heading", "Título", 120),
      optional(long("text", "Texto", 400)),
      long(
        "empty",
        "Mensagem quando não há feiras marcadas",
        200,
        "Aparece quando nenhuma edição confirmada está marcada para o site.",
      ),
    ],
  },
  {
    type: "divider",
    region: "page",
    category: "outros",
    schemaVersion: 1,
    label: "Separador",
    description: "Um desenho para separar secções.",
    appearance: { spacing: true, accent: true },
    fields: [
      {
        key: "style",
        label: "Desenho",
        kind: "choice",
        options: [
          { value: "wave", label: "Onda" },
          { value: "dots", label: "Pontos" },
          { value: "line", label: "Linha" },
        ],
      },
    ],
  },
  {
    type: "header.standard",
    region: "header",
    category: "cabecalho",
    schemaVersion: 1,
    label: "Cabeçalho com menu",
    description: "Logótipo, menu, seletor de idioma e um botão de destaque.",
    fields: [
      { key: "menuId", label: "Menu", kind: "menuRef", optional: true },
      optional(text("ctaLabel", "Texto do botão de destaque", 30)),
      link("ctaLink", "Destino do botão de destaque"),
      toggle("languageSwitcher", "Mostrar o seletor de idioma", true),
      toggle("sticky", "Fixar no topo ao rolar", true),
      optional(
        text(
          "benefit1",
          "Faixa de benefícios: mensagem 1",
          80,
          "Só aparece com a loja aberta. Escreva apenas o que o negócio cumpre.",
        ),
      ),
      optional(text("benefit2", "Faixa de benefícios: mensagem 2", 80)),
      optional(text("benefit3", "Faixa de benefícios: mensagem 3", 80)),
    ],
  },
  {
    type: "header.minimal",
    region: "header",
    category: "cabecalho",
    schemaVersion: 1,
    label: "Cabeçalho simples",
    description: "Só o logótipo, e o seletor de idioma se quiser. Ótimo para páginas de destino.",
    fields: [toggle("languageSwitcher", "Mostrar o seletor de idioma", true)],
  },
  {
    type: "header.none",
    region: "header",
    category: "cabecalho",
    schemaVersion: 1,
    label: "Sem cabeçalho",
    description: "A página não tem cabeçalho.",
    fields: [],
  },
  {
    type: "footer.columns",
    region: "footer",
    category: "rodape",
    schemaVersion: 1,
    label: "Rodapé em colunas",
    description: "Logótipo, frase da marca, colunas de links e contactos.",
    fields: [
      optional(long("tagline", "Frase da marca", 160)),
      {
        key: "columns",
        label: "Colunas de links",
        kind: "items",
        itemLabel: "Coluna",
        min: 0,
        maxItems: 4,
        fields: [
          text("title", "Título da coluna", 40),
          { key: "menuId", label: "Menu", kind: "menuRef" },
        ],
      },
      toggle("showWhatsapp", "Mostrar o WhatsApp", true),
      toggle("showEmail", "Mostrar o email", true),
      toggle("showInstagram", "Mostrar o Instagram", true),
      optional(text("copyright", "Linha de direitos", 120)),
    ],
  },
  {
    type: "footer.minimal",
    region: "footer",
    category: "rodape",
    schemaVersion: 1,
    label: "Rodapé simples",
    description: "Logótipo, frase da marca e contactos, numa só linha.",
    fields: [
      optional(long("tagline", "Frase da marca", 160)),
      toggle("showWhatsapp", "Mostrar o WhatsApp", true),
      toggle("showEmail", "Mostrar o email", true),
      toggle("showInstagram", "Mostrar o Instagram", true),
    ],
  },
] as const satisfies readonly BlockDef[];

export type ComponentType = (typeof COMPONENTS)[number]["type"];

export const componentDef = (type: string): BlockDef | undefined =>
  (COMPONENTS as readonly BlockDef[]).find((component) => component.type === type);

export const PAGE_COMPONENTS = (COMPONENTS as readonly BlockDef[]).filter(
  (component) => component.region === "page",
);

export const layoutComponents = (region: LayoutRegion) =>
  (COMPONENTS as readonly BlockDef[]).filter((component) => component.region === region);

export type BlockContent = Record<string, unknown>;

export const BACKGROUNDS = [
  { value: "areia", label: "Areia" },
  { value: "areia-clara", label: "Areia clara" },
  { value: "areia-escura", label: "Areia escura" },
] as const;

export const SPACINGS = [
  { value: "none", label: "Nenhum" },
  { value: "sm", label: "Pequeno" },
  { value: "md", label: "Médio" },
  { value: "lg", label: "Grande" },
] as const;

export type Appearance = {
  background?: (typeof BACKGROUNDS)[number]["value"] | undefined;
  spacing?: (typeof SPACINGS)[number]["value"] | undefined;
  accent?: Accent | undefined;
};

export const appearanceSchema = z
  .object({
    background: z.enum(BACKGROUNDS.map((item) => item.value) as [string, ...string[]]).optional(),
    spacing: z.enum(SPACINGS.map((item) => item.value) as [string, ...string[]]).optional(),
    accent: z.enum(ACCENTS).optional(),
  })
  .strict() as unknown as z.ZodType<Appearance>;

const translatable = (max: number) =>
  z.object({
    pt: z
      .string()
      .trim()
      .min(1, "Escreva o texto em português.")
      .max(max, `Use no máximo ${max} caracteres.`),
    en: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    es: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
  });

const countMessage = (min: number, max: number) =>
  min === max ? `Precisa ter exatamente ${min}.` : `Entre ${min} e ${max}.`;

const imageRef = z.object({ versionId: z.string().uuid() }).nullable();
const requiredImage = z.object(
  { versionId: z.string().uuid() },
  { invalid_type_error: "Escolha uma imagem." },
);

const optionalTranslatable = (max: number) =>
  z.object({
    pt: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    en: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    es: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
  });

const textSchema = (field: Pick<TextField, "max" | "optional">) =>
  field.optional ? optionalTranslatable(field.max) : translatable(field.max);

const leafSchema = (field: LeafField): z.ZodTypeAny => {
  switch (field.kind) {
    case "text":
    case "long":
      return z.preprocess((value) => value ?? { pt: "", en: "", es: "" }, textSchema(field));
    case "link":
      return field.optional
        ? z.custom<Link | null>(
            (value) => value === null || value === undefined || linkSchema.safeParse(value).success,
            "Escolha o destino do link.",
          )
        : z.custom<Link>(
            (value) => linkSchema.safeParse(value).success,
            "Escolha o destino do link.",
          );
    case "image":
      return field.required ? requiredImage : z.preprocess((value) => value ?? null, imageRef);
    case "toggle":
      return z.preprocess((value) => value ?? field.default, z.boolean());
    case "choice":
      return z.enum(field.options.map((option) => option.value) as [string, ...string[]]);
    case "menuRef":
      return field.optional
        ? z.preprocess((value) => value || null, z.string().uuid().nullable())
        : z.string().uuid("Escolha um menu.");
  }
};

const fieldSchema = (field: FieldDef): z.ZodTypeAny => {
  switch (field.kind) {
    case "gallery":
      return z
        .array(z.object({ image: requiredImage, alt: translatable(field.altMax) }))
        .min(field.min, countMessage(field.min, field.maxItems))
        .max(field.maxItems, countMessage(field.min, field.maxItems));
    case "slots":
      return z
        .array(z.object({ image: imageRef, alt: translatable(field.altMax) }))
        .length(field.count, `Precisa ter exatamente ${field.count}.`);
    case "group":
      return z.object(Object.fromEntries(field.fields.map((sub) => [sub.key, leafSchema(sub)])));
    case "list":
      return z
        .array(translatable(field.max))
        .min(field.min, countMessage(field.min, field.maxItems))
        .max(field.maxItems, countMessage(field.min, field.maxItems));
    case "items":
      return z
        .array(z.object(Object.fromEntries(field.fields.map((sub) => [sub.key, leafSchema(sub)]))))
        .min(field.min, countMessage(field.min, field.maxItems))
        .max(field.maxItems, countMessage(field.min, field.maxItems));
    case "products":
      return z.preprocess(
        (value) => value ?? [],
        z
          .array(z.string().uuid())
          .max(field.max, `Escolha no máximo ${field.max} produtos.`)
          .refine((ids) => new Set(ids).size === ids.length, "Há um produto repetido."),
      );
    case "richText":
      return z.preprocess(
        (value) => value ?? emptyRich(),
        richTranslatableSchema(field.max, field.optional ?? false),
      );
    case "number":
      return z.preprocess(
        (value) => value ?? field.default,
        z.number().int().min(field.min).max(field.max),
      );
    default:
      return leafSchema(field);
  }
};

export const blockSchema = (type: string) => {
  const def = componentDef(type);
  if (!def) return null;
  return z.object(Object.fromEntries(def.fields.map((field) => [field.key, fieldSchema(field)])));
};

const read = (value: unknown, lang: Language) =>
  value && typeof value === "object" ? String((value as Record<string, unknown>)[lang] ?? "") : "";

function localizeLeaf(field: LeafField, value: unknown, lang: Language): unknown {
  switch (field.kind) {
    case "text":
    case "long":
      return read(value, lang);
    case "link":
      return value ?? null;
    case "image":
      return value ?? null;
    case "toggle":
      return typeof value === "boolean" ? value : field.default;
    case "choice":
      return typeof value === "string" ? value : (field.options[0]?.value ?? "");
    case "menuRef":
      return typeof value === "string" && value ? value : null;
  }
}

export function localizeBlock(type: string, content: BlockContent, lang: Language) {
  const def = componentDef(type);
  if (!def) return {};
  const out: Record<string, unknown> = {};
  for (const field of def.fields) {
    const value = content[field.key];
    switch (field.kind) {
      case "gallery":
        out[field.key] = (Array.isArray(value) ? value : []).map(
          (item: { image?: ImageRef | null; alt?: unknown }) => ({
            image: item.image ?? null,
            alt: read(item.alt, lang),
          }),
        );
        break;
      case "slots": {
        const slots = Array.isArray(value)
          ? (value as { image?: ImageRef | null; alt?: unknown }[])
          : ((content[field.altKey] as unknown[] | undefined) ?? []).map((alt) => ({
              image: null,
              alt,
            }));
        out[field.altKey] = slots.map((slot) => read(slot.alt, lang));
        out[field.key] = slots.map((slot) => slot.image ?? null);
        break;
      }
      case "group":
        out[field.key] = Object.fromEntries(
          field.fields.map((sub) => [
            sub.key,
            localizeLeaf(sub, (value as Record<string, unknown> | undefined)?.[sub.key], lang),
          ]),
        );
        break;
      case "list":
        out[field.key] = Array.isArray(value) ? value.map((item) => read(item, lang)) : [];
        break;
      case "items":
        out[field.key] = Array.isArray(value)
          ? value.map((item: Record<string, unknown>, index) => ({
              ...(def.type === "custom" ? { number: String(index + 1).padStart(2, "0") } : {}),
              ...Object.fromEntries(
                field.fields.map((sub) => [sub.key, localizeLeaf(sub, item?.[sub.key], lang)]),
              ),
            }))
          : [];
        break;
      case "richText":
        out[field.key] = richIn(value as RichTranslatable | undefined, lang);
        break;
      case "number":
        out[field.key] = typeof value === "number" ? value : field.default;
        break;
      case "products":
        out[field.key] = Array.isArray(value)
          ? value.filter((id): id is string => typeof id === "string")
          : [];
        break;
      default:
        out[field.key] = localizeLeaf(field, value, lang);
    }
  }
  return out;
}

const emptyText = (): Translatable => ({ pt: "", en: "", es: "" });

export function emptyLeaf(field: LeafField): unknown {
  switch (field.kind) {
    case "text":
    case "long":
      return emptyText();
    case "link":
      return null;
    case "image":
      return null;
    case "toggle":
      return field.default;
    case "choice":
      return field.options[0]?.value ?? "";
    case "menuRef":
      return null;
  }
}

export function emptyBlock(type: string): BlockContent {
  const def = componentDef(type);
  if (!def) return {};
  const content: BlockContent = {};
  for (const field of def.fields) {
    switch (field.kind) {
      case "gallery":
        content[field.key] = [];
        break;
      case "slots":
        content[field.key] = Array.from({ length: field.count }, () => ({
          image: null,
          alt: emptyText(),
        }));
        break;
      case "group":
        content[field.key] = Object.fromEntries(
          field.fields.map((sub) => [sub.key, emptyLeaf(sub)]),
        );
        break;
      case "list":
        content[field.key] = Array.from({ length: field.min }, emptyText);
        break;
      case "items":
        content[field.key] = Array.from({ length: field.min }, () =>
          Object.fromEntries(field.fields.map((sub) => [sub.key, emptyLeaf(sub)])),
        );
        break;
      case "richText":
        content[field.key] = emptyRich();
        break;
      case "number":
        content[field.key] = field.default;
        break;
      case "products":
        content[field.key] = [];
        break;
      default:
        content[field.key] = emptyLeaf(field);
    }
  }
  return content;
}

export const normalizeContent = (type: string, content: BlockContent): BlockContent => ({
  ...emptyBlock(type),
  ...content,
});

export function blockTexts(type: string, content: BlockContent) {
  const def = componentDef(type);
  if (!def) return [];
  const texts: { label: string; value: Translatable }[] = [];
  const asT = (value: unknown) => (value ?? emptyText()) as Translatable;
  const push = (sub: Pick<TextField, "optional">, label: string, value: unknown) => {
    const text = asT(value);
    if (sub.optional && !text.pt.trim()) return;
    texts.push({ label, value: text });
  };
  const leaf = (sub: LeafField, label: string, value: unknown) => {
    if (sub.kind === "text" || sub.kind === "long") push(sub, label, value);
    if (sub.kind === "link") {
      const target = value as Link | null | undefined;
      if (target?.kind === "whatsapp")
        texts.push({ label: `${label} › mensagem`, value: asT(target.message) });
    }
  };
  for (const field of def.fields) {
    const value = content[field.key];
    switch (field.kind) {
      case "gallery":
      case "slots":
        (Array.isArray(value) ? value : []).forEach((item: { alt?: unknown }, index) =>
          texts.push({
            label: `${field.itemLabel} ${index + 1} › texto alternativo`,
            value: asT(item.alt),
          }),
        );
        break;
      case "group":
        for (const sub of field.fields) {
          leaf(
            sub,
            `${field.label} › ${sub.label}`,
            (value as Record<string, unknown> | undefined)?.[sub.key],
          );
        }
        break;
      case "list":
        (Array.isArray(value) ? value : []).forEach((item, index) =>
          texts.push({ label: `${field.itemLabel} ${index + 1}`, value: asT(item) }),
        );
        break;
      case "items":
        (Array.isArray(value) ? value : []).forEach((item: Record<string, unknown>, index) => {
          for (const sub of field.fields) {
            leaf(sub, `${field.itemLabel} ${index + 1} › ${sub.label}`, item?.[sub.key]);
          }
        });
        break;
      case "richText": {
        const rich = value as RichTranslatable | undefined;
        if (field.optional && !docText(rich?.pt).trim()) break;
        texts.push({
          label: field.label,
          value: Object.fromEntries(
            SUPPORTED_LANGUAGES.map((lang) => [lang, docText(rich?.[lang]).trim()]),
          ) as Translatable,
        });
        break;
      }
      case "number":
      case "products":
        break;
      default:
        leaf(field, field.label, value);
    }
  }
  return texts;
}

export function blockImages(type: string, content: BlockContent): string[] {
  const def = componentDef(type);
  if (!def) return [];
  const ids: string[] = [];
  const ref = (value: unknown) => {
    const versionId = (value as ImageRef | null | undefined)?.versionId;
    if (versionId) ids.push(versionId);
  };
  for (const field of def.fields) {
    const value = content[field.key];
    if (field.kind === "image") ref(value);
    if ((field.kind === "slots" || field.kind === "gallery") && Array.isArray(value)) {
      for (const slot of value as { image?: ImageRef | null }[]) ref(slot.image);
    }
    if (field.kind === "group") {
      for (const sub of field.fields) {
        if (sub.kind === "image") ref((value as Record<string, unknown> | undefined)?.[sub.key]);
      }
    }
    if (field.kind === "items" && Array.isArray(value)) {
      for (const item of value) {
        for (const sub of field.fields) if (sub.kind === "image") ref(item?.[sub.key]);
      }
    }
    if (field.kind === "richText") {
      for (const lang of SUPPORTED_LANGUAGES) {
        ids.push(...docImages((value as RichTranslatable | undefined)?.[lang]));
      }
    }
  }
  return [...new Set(ids)];
}

export function blockLinks(type: string, content: BlockContent): { label: string; link: Link }[] {
  const def = componentDef(type);
  if (!def) return [];
  const out: { label: string; link: Link }[] = [];
  const add = (label: string, value: unknown) => {
    if (value && typeof value === "object") out.push({ label, link: value as Link });
  };
  for (const field of def.fields) {
    const value = content[field.key];
    if (field.kind === "link") add(field.label, value);
    if (field.kind === "group") {
      for (const sub of field.fields) {
        if (sub.kind === "link")
          add(
            `${field.label} › ${sub.label}`,
            (value as Record<string, unknown> | undefined)?.[sub.key],
          );
      }
    }
    if (field.kind === "items" && Array.isArray(value)) {
      value.forEach((item, index) => {
        for (const sub of field.fields) {
          if (sub.kind === "link")
            add(`${field.itemLabel} ${index + 1} › ${sub.label}`, item?.[sub.key]);
        }
      });
    }
    if (field.kind === "richText") {
      for (const lang of SUPPORTED_LANGUAGES) {
        for (const found of docLinks((value as RichTranslatable | undefined)?.[lang])) {
          add(`${field.label} (${lang})`, found);
        }
      }
    }
  }
  return out;
}

export function blockMenus(type: string, content: BlockContent): string[] {
  const def = componentDef(type);
  if (!def) return [];
  const ids: string[] = [];
  const add = (value: unknown) => typeof value === "string" && value && ids.push(value);
  for (const field of def.fields) {
    const value = content[field.key];
    if (field.kind === "menuRef") add(value);
    if (field.kind === "items" && Array.isArray(value)) {
      for (const item of value) {
        for (const sub of field.fields) if (sub.kind === "menuRef") add(item?.[sub.key]);
      }
    }
  }
  return [...new Set(ids)];
}
