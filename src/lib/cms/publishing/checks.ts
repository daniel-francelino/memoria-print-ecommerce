import { LANGUAGE_LABELS } from "@/lib/shared/language";

import {
  COMPONENTS,
  blockLinks,
  blockMenus,
  blockSchema,
  blockTexts,
  componentDef,
  normalizeContent,
  type BlockDef,
} from "@/lib/shared/content/blocks";
import { linkSchema, type Link } from "@/lib/shared/content/link";
import { settingSchemas } from "@/lib/shared/content/schemas";
import {
  OFF_TONE_WORDS,
  SETTING_KEYS,
  pageSeo,
  settingLabels,
  type ChangeKey,
  type Language,
  type PlacedBlock,
  type SettingKey,
  type SiteIssue,
  type SiteLayout,
  type SiteMenu,
  type SitePage,
  type SiteSettingsMap,
  type Translatable,
} from "@/lib/shared/content/types";

const lower = (text: string) => text.toLocaleLowerCase("pt-PT");

/** Off-tone words found in a text (whole words, case-insensitive). */
export const offToneWords = (text: string) => {
  const words = new Set(lower(text).split(/[^\p{L}]+/u));
  return OFF_TONE_WORDS.filter((word) => words.has(word));
};

const missing = (value: Translatable, languages: Language[]) =>
  languages.filter((lang) => !value[lang].trim());

const languageList = (languages: Language[]) =>
  languages.map((lang) => LANGUAGE_LABELS[lang]).join(", ");

/** Today as `aaaa-mm-dd` in Lisbon, to compare with the announcement dates. */
const todayInLisbon = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());

/**
 * Checks the settings before publishing. Errors block the publication (something would be
 * missing or broken on the site); warnings are shown but do not block.
 */
export function checkSiteSettings(settings: Partial<Record<SettingKey, unknown>>): SiteIssue[] {
  const issues: SiteIssue[] = [];

  for (const key of SETTING_KEYS) {
    if (!settingSchemas[key].safeParse(settings[key]).success) {
      issues.push({
        level: "error",
        group: key,
        message: `«${settingLabels[key]}» tem dados incompletos ou inválidos. Abra, corrija e salve.`,
      });
    }
  }
  if (issues.length > 0) return issues;

  const valid = settings as SiteSettingsMap;
  const others = valid.languages.active.filter((lang) => lang !== "pt");

  const seoMissing = [
    ...new Set([
      ...missing(valid.seo_defaults.title, others),
      ...missing(valid.seo_defaults.description, others),
    ]),
  ];
  if (seoMissing.length > 0) {
    issues.push({
      level: "warning",
      group: "seo_defaults",
      message: `Falta o título ou a descrição em ${languageList(seoMissing)}. Será usado o português.`,
    });
  }

  const templates = valid.message_templates;
  const templatesMissing = [
    ...new Set([
      ...missing(templates.generic, others),
      ...missing(templates.custom, others),
      ...missing(templates.perPrint, others),
    ]),
  ];
  if (templatesMissing.length > 0) {
    issues.push({
      level: "error",
      group: "message_templates",
      message: `Faltam mensagens em ${languageList(templatesMissing)} (idioma ativo).`,
    });
  }
  if (
    valid.languages.active.some(
      (lang) => templates.perPrint[lang] && !templates.perPrint[lang].includes("{{print}}"),
    )
  ) {
    issues.push({
      level: "warning",
      group: "message_templates",
      message: "A mensagem «Quero este print» não usa {{print}}: o nome do print não vai aparecer.",
    });
  }

  const announcement = valid.announcement;
  if (announcement.enabled) {
    const announcementMissing = missing(announcement.text, others);
    if (announcementMissing.length > 0) {
      issues.push({
        level: "error",
        group: "announcement",
        message: `O aviso está ativado mas falta o texto em ${languageList(announcementMissing)}.`,
      });
    }
    if (announcement.endsOn && announcement.endsOn < todayInLisbon()) {
      issues.push({
        level: "warning",
        group: "announcement",
        message: "O aviso está ativado mas a data de fim já passou: não vai aparecer.",
      });
    }
  }

  const texts: [SettingKey, Translatable][] = [
    ["seo_defaults", valid.seo_defaults.title],
    ["seo_defaults", valid.seo_defaults.description],
    ["message_templates", templates.generic],
    ["message_templates", templates.custom],
    ["message_templates", templates.perPrint],
    ["announcement", announcement.text],
  ];
  const toneByGroup = new Map<SettingKey, Set<string>>();
  for (const [group, text] of texts) {
    for (const word of offToneWords(Object.values(text).join(" "))) {
      toneByGroup.set(group, (toneByGroup.get(group) ?? new Set()).add(word));
    }
  }
  for (const [group, words] of toneByGroup) {
    issues.push({
      level: "warning",
      group,
      message: `«${settingLabels[group]}» usa ${[...words].map((word) => `«${word}»`).join(", ")}, fora do tom de voz da marca.`,
    });
  }

  return issues;
}

// Structure: pages, blocks, menus and layouts -------------------------------------------------------------

export type StructureData = {
  pages: SitePage[];
  /** The blocks of each page (by page id), in order, hidden ones included. */
  blocks: Record<string, PlacedBlock[]>;
  menus: SiteMenu[];
  layouts: SiteLayout[];
  languages: Language[];
  /** Ids of the collections that are on the site (the target of a «collection» link). */
  collections: Set<string>;
};

/** Name of a page in messages. */
export const pageName = (page: SitePage | undefined) =>
  page?.title.pt.trim() || page?.paths.pt || "Página";

/**
 * Why a link would lead nowhere (a page that was deleted or is not on the site, a section that no
 * longer exists, a collection that is off the site), or null when it is fine.
 */
export function linkProblem(link: unknown, data: StructureData): string | null {
  const parsed = linkSchema.safeParse(link);
  if (!parsed.success) return "o destino ainda não foi escolhido";
  const target: Link = parsed.data;
  const pageById = (id: string) => data.pages.find((page) => page.id === id);
  switch (target.kind) {
    case "page": {
      const page = pageById(target.pageId);
      if (!page) return "a página de destino já não existe";
      if (!page.marked) return `a página «${pageName(page)}» não está marcada para o site`;
      return null;
    }
    case "anchor": {
      const page = pageById(target.pageId);
      if (!page) return "a página de destino já não existe";
      if (!page.marked) return `a página «${pageName(page)}» não está marcada para o site`;
      const block = (data.blocks[page.id] ?? []).find((item) => item.id === target.blockId);
      if (!block || !block.visible)
        return `a secção de destino já não está na página «${pageName(page)}»`;
      if (!block.anchor) return `a secção de destino não tem âncora na página «${pageName(page)}»`;
      return null;
    }
    case "collection":
      return data.collections.has(target.collectionId)
        ? null
        : "a coleção de destino não está no site";
    default:
      return null;
  }
}

const sortedBlocks = (blocks: PlacedBlock[]) =>
  [...blocks].sort((a, b) => a.sortOrder - b.sortOrder);

/**
 * Checks the pages, their blocks, the menus and the layouts before publishing. Only pages marked
 * for the site are checked; visible blocks need every text in Portuguese and in the other active
 * languages (errors), every link must lead somewhere, and each system page needs the components
 * it cannot work without.
 */
export function checkStructure(data: StructureData): SiteIssue[] {
  const issues: SiteIssue[] = [];
  const others = data.languages.filter((lang) => lang !== "pt");
  const layoutById = (id: string | null) => data.layouts.find((layout) => layout.id === id);
  const menuIds = new Set(data.menus.map((menu) => menu.id));
  const defaultOf = (region: "header" | "footer") =>
    data.layouts.find((layout) => layout.region === region && layout.isDefault);

  for (const region of ["header", "footer"] as const) {
    if (!defaultOf(region)) {
      issues.push({
        level: "error",
        group: "layouts",
        message: `Não há ${region === "header" ? "um cabeçalho" : "um rodapé"} padrão: crie um e marque-o como padrão.`,
      });
    }
  }

  for (const page of data.pages.filter((item) => item.marked)) {
    const name = pageName(page);
    const pageItem = { kind: "page" as const, pageId: page.id };
    const blocks = sortedBlocks(data.blocks[page.id] ?? []);
    const visible = blocks.filter((block) => block.visible);

    const absentTitle = missing(page.title, others);
    if (!page.title.pt.trim() || absentTitle.length > 0) {
      issues.push({
        level: "error",
        group: "pages",
        item: pageItem,
        message: `O título da página «${name}» falta em ${languageList(page.title.pt.trim() ? absentTitle : ["pt", ...absentTitle])}.`,
      });
    }
    if (visible.length === 0) {
      issues.push({
        level: "error",
        group: "pages",
        item: pageItem,
        message: `A página «${name}» está marcada para o site mas não tem blocos visíveis.`,
      });
    }

    if (page.systemKey) {
      for (const def of requiredComponents(page.systemKey)) {
        if (!visible.some((block) => block.component === def.type)) {
          issues.push({
            level: "error",
            group: "pages",
            item: pageItem,
            message: `A página «${name}» precisa do bloco «${def.label}» (visível).`,
          });
        }
      }
    }

    for (const region of ["header", "footer"] as const) {
      const chosen = layoutById(region === "header" ? page.headerId : page.footerId);
      if (!chosen && !defaultOf(region)) {
        issues.push({
          level: "error",
          group: "pages",
          item: pageItem,
          message: `A página «${name}» fica sem ${region === "header" ? "cabeçalho" : "rodapé"}: escolha um ou defina um padrão.`,
        });
      }
    }

    // One of each component that only allows one, and no repeated anchors.
    const seen = new Map<string, number>();
    const anchors = new Map<string, number>();
    for (const block of visible) {
      seen.set(block.component, (seen.get(block.component) ?? 0) + 1);
      if (block.anchor) anchors.set(block.anchor, (anchors.get(block.anchor) ?? 0) + 1);
    }
    for (const [type, count] of seen) {
      const def = componentDef(type);
      if (def?.singleton && count > 1) {
        issues.push({
          level: "error",
          group: "pages",
          item: pageItem,
          message: `A página «${name}» tem ${count} blocos «${def.label}», mas só pode ter um.`,
        });
      }
    }
    for (const [anchor, count] of anchors) {
      if (count > 1) {
        issues.push({
          level: "error",
          group: "pages",
          item: pageItem,
          message: `A página «${name}» repete a âncora «${anchor}» em ${count} blocos.`,
        });
      }
    }

    for (const block of visible) {
      const def = componentDef(block.component);
      const item = { kind: "block" as const, pageId: page.id, blockId: block.id };
      const label = block.name || def?.label || block.component;
      const where = `${name} › ${label}`;
      const content = normalizeContent(block.component, block.content);
      if (!def || !blockSchema(block.component)?.safeParse(content).success) {
        issues.push({
          level: "error",
          group: "pages",
          item,
          message: `«${where}» tem campos por preencher ou dados inválidos. Abra, corrija e salve.`,
        });
        continue;
      }
      const texts = blockTexts(block.component, content);
      const absent = [...new Set(texts.flatMap((text) => missing(text.value, others)))];
      if (absent.length > 0) {
        const count = texts.filter((text) => missing(text.value, others).length > 0).length;
        issues.push({
          level: "error",
          group: "pages",
          item,
          message: `«${where}»: ${count} ${count === 1 ? "texto sem tradução" : "textos sem tradução"} em ${languageList(absent)} (idioma ativo).`,
        });
      }
      const words = [
        ...new Set(texts.flatMap((text) => offToneWords(Object.values(text.value).join(" ")))),
      ];
      if (words.length > 0) {
        issues.push({
          level: "warning",
          group: "pages",
          item,
          message: `«${where}» usa ${words.map((word) => `«${word}»`).join(", ")}, fora do tom de voz da marca.`,
        });
      }
      for (const found of blockLinks(block.component, content)) {
        const problem = linkProblem(found.link, data);
        if (problem) {
          issues.push({
            level: "error",
            group: "pages",
            item,
            message: `«${where}» › ${found.label}: ${problem}.`,
          });
        }
      }
      for (const menu of blockMenus(block.component, content)) {
        if (!menuIds.has(menu)) {
          issues.push({
            level: "error",
            group: "pages",
            item,
            message: `«${where}» usa um menu que já não existe.`,
          });
        }
      }
    }

    const seo = pageSeo(page.seo);
    const seoTexts = [seo.title, seo.description].filter((value) => value.pt.trim());
    const seoAbsent = [...new Set(seoTexts.flatMap((value) => missing(value, others)))];
    if (seoAbsent.length > 0) {
      issues.push({
        level: "warning",
        group: "pages",
        item: pageItem,
        message: `SEO da página «${name}»: falta a tradução em ${languageList(seoAbsent)}. Será usado o português.`,
      });
    }
  }

  for (const menu of data.menus) {
    const item = { kind: "menu" as const, id: menu.id };
    const shown = menu.items.filter((entry) => entry.visible);
    if (
      shown.length === 0 &&
      data.layouts.some((layout) => blockMenus(layout.component, layout.content).includes(menu.id))
    ) {
      issues.push({
        level: "warning",
        group: "menus",
        item,
        message: `O menu «${menu.name}» está vazio, mas é usado por um cabeçalho ou rodapé.`,
      });
    }
    for (const entry of shown) {
      const label = entry.label.pt.trim() || "(sem texto)";
      const absent = missing(entry.label, data.languages);
      if (absent.length > 0) {
        issues.push({
          level: "error",
          group: "menus",
          item,
          message: `Menu «${menu.name}» › «${label}»: falta o texto em ${languageList(absent)}.`,
        });
      }
      const problem = linkProblem(entry.link, data);
      if (problem) {
        issues.push({
          level: "error",
          group: "menus",
          item,
          message: `Menu «${menu.name}» › «${label}»: ${problem}.`,
        });
      }
    }
  }

  for (const layout of data.layouts) {
    const item = { kind: "layout" as const, id: layout.id };
    const def = componentDef(layout.component);
    const content = normalizeContent(layout.component, layout.content);
    if (!def || !blockSchema(layout.component)?.safeParse(content).success) {
      issues.push({
        level: "error",
        group: "layouts",
        item,
        message: `«${layout.name}» tem campos por preencher ou dados inválidos. Abra, corrija e salve.`,
      });
      continue;
    }
    const texts = blockTexts(layout.component, content);
    const absent = [...new Set(texts.flatMap((text) => missing(text.value, others)))];
    if (absent.length > 0) {
      issues.push({
        level: "error",
        group: "layouts",
        item,
        message: `«${layout.name}»: faltam textos em ${languageList(absent)} (idioma ativo).`,
      });
    }
    for (const found of blockLinks(layout.component, content)) {
      const problem = linkProblem(found.link, data);
      if (problem) {
        issues.push({
          level: "error",
          group: "layouts",
          item,
          message: `«${layout.name}» › ${found.label}: ${problem}.`,
        });
      }
    }
    for (const menu of blockMenus(layout.component, content)) {
      if (!menuIds.has(menu)) {
        issues.push({
          level: "error",
          group: "layouts",
          item,
          message: `«${layout.name}» usa um menu que já não existe.`,
        });
      }
    }
  }

  return issues;
}

/** The components a system page cannot work without. */
function requiredComponents(key: "home" | "catalog") {
  return COMPONENT_LIST.filter((def) => def.requiredOn?.includes(key));
}

const COMPONENT_LIST = COMPONENTS as readonly BlockDef[];

/** Which change group an issue belongs to (kept for callers that group issues). */
export const issueGroup = (issue: SiteIssue): ChangeKey => issue.group;
