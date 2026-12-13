import type { Json } from "@/lib/shared/supabase/database.types";
import { QuoteEnvironment, QuoteSource } from "@/lib/shared/markets/pricing-types";
import { normalizePrintSpec, PRINT_FORMATS, PRINT_ORIENTATIONS } from "@/lib/erp/pod/file-spec";
import type { PrintFormat, PrintOrientation } from "@/lib/erp/pod/file-spec";
import type { PrintSpecProposal } from "@/lib/erp/pod/file-spec-prefill";
import type { PodProductSnapshot } from "@/lib/erp/pod/product-inspect";
import type { PodProductCandidate } from "@/lib/erp/pod/product-suggest";
import { PodStockStatus } from "@/lib/shared/pod/types";
import { podReadinessGapLabels, type PodReadinessGap } from "@/lib/erp/pod/readiness";
import {
  POD_EVIDENCE_MAX,
  PodDestinationStatus,
  PodLinkStatus,
  podLinkStatusLabels,
  podEnvironmentLabels,
  type PodEnvironment,
} from "@/lib/erp/pod/types";

export const EXTERNAL_SUPPLY_ONLY_NOTE =
  "Só variações com fornecimento «Produção externa» podem ser vinculadas ao fornecedor de impressão. Altere o fornecimento da variação para vincular.";
export const LINK_LOCKED_BY_PRICE_NOTE =
  "Se houver preço ativo para esta variação, retire o preço antes de mudar o vínculo ou os destinos.";
export const QUOTE_FORCE_LABEL = "Cotar de novo mesmo se houver cotação recente";

export const orientationLabels: Record<PrintOrientation, string> = {
  any: "Qualquer",
  portrait: "Retrato",
  landscape: "Paisagem",
  square: "Quadrada",
};

export const printFormatLabels: Record<PrintFormat, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
  "application/pdf": "PDF",
};

export const quoteSourceLabels: Record<QuoteSource, string> = {
  [QuoteSource.Provider]: "Fornecedor",
  [QuoteSource.Manual]: "Manual",
};

export type LinkTransition = { status: PodLinkStatus; label: string; destructive: boolean };

const TRANSITIONS: Record<PodLinkStatus, LinkTransition[]> = {
  [PodLinkStatus.Draft]: [
    { status: PodLinkStatus.Verified, label: "Marcar como verificado", destructive: false },
    { status: PodLinkStatus.Retired, label: "Retirar vínculo", destructive: true },
  ],
  [PodLinkStatus.Verified]: [
    { status: PodLinkStatus.Draft, label: "Voltar para rascunho", destructive: false },
    { status: PodLinkStatus.Retired, label: "Retirar vínculo", destructive: true },
  ],
  [PodLinkStatus.Retired]: [
    { status: PodLinkStatus.Draft, label: "Reativar como rascunho", destructive: false },
  ],
};

export function linkTransitions(status: PodLinkStatus, hasVerifiedDestination: boolean) {
  return TRANSITIONS[status].filter(
    (item) => item.status !== PodLinkStatus.Verified || hasVerifiedDestination,
  );
}

export function linkStatusLabel(status: PodLinkStatus): string {
  return podLinkStatusLabels[status];
}

export type PodSpecForm = {
  widthPx: string;
  heightPx: string;
  bleedPx: string;
  orientation: PrintOrientation;
  formats: PrintFormat[];
};

export const emptySpecForm = (): PodSpecForm => ({
  widthPx: "",
  heightPx: "",
  bleedPx: "0",
  orientation: "any",
  formats: ["image/jpeg", "image/png"],
});

export function specToForm(spec: Json | null | undefined): PodSpecForm {
  if (spec === null || spec === undefined) return emptySpecForm();
  const normalized = normalizePrintSpec(spec);
  return {
    widthPx: normalized.widthPx === null ? "" : String(normalized.widthPx),
    heightPx: normalized.heightPx === null ? "" : String(normalized.heightPx),
    bleedPx: normalized.bleedPx === null ? "0" : String(normalized.bleedPx),
    orientation: normalized.orientation ?? "any",
    formats: normalized.formats ?? [],
  };
}

export type SpecBuild =
  { ok: true; spec: Record<string, unknown> } | { ok: false; errors: Record<string, string> };

const parseBounded = (raw: string, min: number, max: number): number | null => {
  const text = raw.trim();
  if (!/^\d{1,6}$/.test(text)) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
};

export function buildPodSpec(form: PodSpecForm): SpecBuild {
  const errors: Record<string, string> = {};
  const width = parseBounded(form.widthPx, 1, 999_999);
  const height = parseBounded(form.heightPx, 1, 999_999);
  const bleed = form.bleedPx.trim() === "" ? 0 : parseBounded(form.bleedPx, 0, 9999);
  if (width === null) errors["widthPx"] = "Informe a largura em pixels (inteiro, mínimo 1).";
  if (height === null) errors["heightPx"] = "Informe a altura em pixels (inteiro, mínimo 1).";
  if (bleed === null) errors["bleedPx"] = "A sangria deve ser um inteiro de 0 a 9999 pixels.";
  if (!(PRINT_ORIENTATIONS as readonly string[]).includes(form.orientation)) {
    errors["orientation"] = "Escolha uma orientação.";
  }
  const formats = [...new Set(form.formats)].filter((item) =>
    (PRINT_FORMATS as readonly string[]).includes(item),
  );
  if (formats.length < 1) errors["formats"] = "Escolha ao menos um formato de arquivo.";
  if (Object.keys(errors).length > 0 || width === null || height === null || bleed === null) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    spec: {
      width_px: width,
      height_px: height,
      bleed_px: bleed,
      orientation: form.orientation,
      formats: formats.sort(),
    },
  };
}

export function validateProductUid(raw: string, max: number): string | null {
  const text = raw.trim();
  if (text === "") return "Informe o identificador do produto no fornecedor.";
  if (text.length > max) return `Use no máximo ${max} caracteres.`;
  return null;
}

export type DestinationDraft = {
  status: PodDestinationStatus;
  fulfillmentCountry: string;
  evidence: string;
};

export function validateDestination(draft: DestinationDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const country = draft.fulfillmentCountry.trim().toUpperCase();
  if (country !== "" && !/^[A-Z]{2}$/.test(country)) {
    errors["fulfillmentCountry"] = "Use o código de 2 letras do país (por exemplo, PT).";
  }
  const evidence = draft.evidence.trim();
  if (draft.status === PodDestinationStatus.Verified && evidence === "") {
    errors["evidence"] = "Para marcar como verificado, registre a evidência.";
  }
  if (evidence.length > POD_EVIDENCE_MAX) {
    errors["evidence"] = `Use no máximo ${POD_EVIDENCE_MAX} caracteres.`;
  }
  return errors;
}

export function quoteAgeLabel(quotedAt: string, now: Date): string {
  const quoted = Date.parse(quotedAt);
  if (Number.isNaN(quoted)) return "—";
  const minutes = Math.max(0, Math.floor((now.getTime() - quoted) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

export type QuoteValidity = "open" | "valid" | "expired";

export function quoteValidity(validUntil: string | null, now: Date): QuoteValidity {
  if (validUntil === null) return "open";
  return Date.parse(validUntil) > now.getTime() ? "valid" : "expired";
}

export const quoteValidityLabels: Record<QuoteValidity, string> = {
  open: "Sem prazo de validade",
  valid: "Dentro da validade",
  expired: "Vencida",
};

export function quoteEnvironmentLabel(environment: string): string {
  return environment === QuoteEnvironment.Sandbox || environment === QuoteEnvironment.Production
    ? podEnvironmentLabels[environment as PodEnvironment]
    : environment;
}

export function quoteSourceLabel(source: string): string {
  return source === QuoteSource.Provider || source === QuoteSource.Manual
    ? quoteSourceLabels[source]
    : source;
}

export type OutcomeInput = {
  country: string;
  ok: boolean;
  recorded: number;
  pending: number;
  retryable: boolean;
  notAttempted: boolean;
  message: string | null;
};

export type OutcomeTone = "success" | "warning" | "negative" | "neutral";
export type OutcomeLine = { country: string; tone: OutcomeTone; text: string };

function recordedLine(outcome: OutcomeInput): OutcomeLine {
  const parts = [
    outcome.recorded === 1 ? "1 cotação registrada" : `${outcome.recorded} cotações registradas`,
  ];
  if (outcome.pending > 0) parts.push(`${outcome.pending} por apurar`);
  return {
    country: outcome.country,
    tone: outcome.pending > 0 ? "warning" : "success",
    text: `${parts.join("; ")}.`,
  };
}

export function outcomeLine(outcome: OutcomeInput): OutcomeLine {
  if (outcome.ok) return recordedLine(outcome);
  if (outcome.notAttempted) {
    return {
      country: outcome.country,
      tone: "neutral",
      text: "Não tentado nesta chamada (limite de países por vez). Atualize de novo.",
    };
  }
  const base = outcome.message ?? "Não foi possível atualizar a cotação.";
  return {
    country: outcome.country,
    tone: outcome.retryable ? "warning" : "negative",
    text: outcome.retryable ? `${base} Tente de novo.` : base,
  };
}

export function readinessLines(gaps: readonly PodReadinessGap[]): string[] {
  return gaps.map((gap) => podReadinessGapLabels[gap]);
}

export const RETIRED_LINK_NOTE =
  "Vínculo retirado: somente leitura. Produto, destinos e cotações antigas continuam visíveis. Para usar de novo, reative como rascunho.";
export const SAVE_RESETS_DESTINATIONS_NOTE =
  "Mudar o produto ou a especificação volta todos os destinos para «Não verificado». Será preciso verificá-los de novo.";

export function canCreateLink(link: { status: PodLinkStatus } | null): boolean {
  return link === null;
}

export function isRetiredLink(link: { status: PodLinkStatus } | null): boolean {
  return link !== null && link.status === PodLinkStatus.Retired;
}

export function transitionDescription(status: PodLinkStatus, from: PodLinkStatus): string {
  if (status === PodLinkStatus.Retired) {
    return "A variação deixa de usar este fornecedor. Para usar de novo, reative o vínculo como rascunho.";
  }
  if (from === PodLinkStatus.Retired) {
    return "O vínculo volta como rascunho e todos os destinos que não estavam «Não verificado» voltam para «Não verificado». Será preciso verificá-los de novo.";
  }
  return "O estado do vínculo muda e a prontidão por país é recalculada.";
}

export function specOrProductChanged(
  link: { productUid: string; spec: Json },
  productUid: string,
  spec: PodSpecForm,
): boolean {
  const built = buildPodSpec(spec);
  if (!built.ok) return true;
  const stored = buildPodSpec(specToForm(link.spec));
  const storedSpec = stored.ok ? JSON.stringify(stored.spec) : null;
  return link.productUid !== productUid.trim() || storedSpec !== JSON.stringify(built.spec);
}

export function quoteBlockHint(
  environment: string,
  source: string,
  validity: QuoteValidity,
): string | null {
  if (environment === QuoteEnvironment.Sandbox) {
    return "Cotação de teste (sandbox): não libera a ativação de preço.";
  }
  if (source === QuoteSource.Manual) {
    return "Cotação manual: não libera a ativação de preço.";
  }
  if (validity === "expired") {
    return "Cotação vencida: use «Atualizar cotação» para ativar preço.";
  }
  return null;
}

export const QUOTE_FORCE_HINT_NO_LINK = "Vincule a variação ao fornecedor antes de cotar.";
export const QUOTE_FORCE_HINT_NO_PERMISSION = "Você não tem permissão para atualizar cotações.";

export const INSPECT_PRODUCT_LABEL = "Consultar produto no fornecedor";
export const INSPECT_PRODUCT_BUSY_LABEL = "Consultando...";
export const INSPECT_PRODUCT_NEEDS_UID_NOTE =
  "Informe o identificador do produto para consultá-lo.";
export const INSPECT_SAVE_VALIDATES_NOTE =
  "Ao salvar, o produto é consultado no fornecedor: um identificador desconhecido bloqueia o vínculo. Se o fornecedor não responder, o vínculo é salvo como rascunho sem validação e o aviso aparece depois de salvar.";
export const DESTINATIONS_BLOCKED_ERROR =
  "País não suportado pelo fornecedor: só pode ser registrado como «Indisponível».";
export const SNAPSHOT_TITLE = "Dados do produto no fornecedor";
export const SNAPSHOT_EMPTY_NOTE =
  "Ainda não há dados do fornecedor para este vínculo. Consulte o produto ou salve o vínculo.";
export const DESTINATIONS_INSPECT_LABEL = "Consultar países do fornecedor";
export const DESTINATIONS_INSPECT_BUSY_LABEL = "Consultando...";
export const DESTINATIONS_NEED_INSPECTION_NOTE =
  "Consulte os países do fornecedor para escolher o destino.";
export const DESTINATIONS_BLOCKED_SUFFIX = "não suportado";
export const DESTINATIONS_PROPOSED_NOTE =
  "Países propostos pelo fornecedor. Países não suportados só podem ser registrados como «Indisponível». O destino só conta como pronto depois de verificado.";
export const DESTINATIONS_EMPTY_PROPOSAL_NOTE =
  "O fornecedor não informou países suportados para este produto.";

export function snapshotLines(snapshot: PodProductSnapshot): string[] {
  const lines: string[] = [];
  if (snapshot.widthMm !== null && snapshot.heightMm !== null) {
    lines.push(`Dimensões: ${snapshot.widthMm} × ${snapshot.heightMm} mm`);
  }
  if (snapshot.orientation) lines.push(`Orientação: ${snapshot.orientation}`);
  if (snapshot.isStockable !== null) {
    lines.push(`Estoque limitado: ${snapshot.isStockable ? "sim" : "não"}`);
  }
  if (snapshot.supportedCount !== null) {
    lines.push(`Países suportados: ${snapshot.supportedCount}`);
  }
  if (snapshot.notSupportedCount !== null) {
    lines.push(`Países não suportados: ${snapshot.notSupportedCount}`);
  }
  const attributes = Object.entries(snapshot.attributes);
  if (attributes.length > 0) {
    lines.push(`Atributos: ${attributes.map(([key, value]) => `${key}=${value}`).join(", ")}`);
  }
  return lines;
}

export const SUGGEST_LABEL = "Sugerir produto Gelato";
export const SUGGEST_BUSY_LABEL = "Buscando...";
export const SUGGEST_TITLE = "Candidatos do fornecedor";
export const SUGGEST_EMPTY_NOTE =
  "O fornecedor não encontrou produtos para as opções desta variação. Informe o identificador manualmente.";
export const SUGGEST_TRUNCATED_NOTE =
  "Há mais candidatos do que o exibido. Informe o identificador manualmente se o produto não estiver na lista.";
export const SUGGEST_UNMAPPED_NOTE =
  "Opções sem correspondência no fornecedor, não usadas na busca:";
export const SUGGEST_PROVISIONAL_NOTE =
  "O mapeamento de opções é provisório. Confira o produto escolhido antes de salvar; nada é vinculado sozinho.";
export const SUGGEST_USE_LABEL = "Usar este";
export const PREFILL_TITLE = "Sugestão de especificação do arquivo";
export const PREFILL_APPLY_LABEL = "Aplicar sugestão";
export const PREFILL_NOTE =
  "A sugestão só preenche largura, altura e orientação. Sangria e formatos não mudam, e nada é salvo até você salvar o vínculo.";

export function prefillLine(proposal: PrintSpecProposal): string {
  return `${proposal.widthPx} × ${proposal.heightPx} px (${orientationLabels[proposal.orientation]}, ${proposal.dpi} DPI)`;
}

export function prefillDiffers(proposal: PrintSpecProposal, form: PodSpecForm): boolean {
  return (
    form.widthPx.trim() !== String(proposal.widthPx) ||
    form.heightPx.trim() !== String(proposal.heightPx) ||
    form.orientation !== proposal.orientation
  );
}

export function candidateLine(candidate: PodProductCandidate): string {
  const attributes = Object.entries(candidate.attributes)
    .map(([key, value]) => `${key}=${value}`)
    .join(", ");
  return [candidate.title, candidate.productUid, attributes].filter(Boolean).join(" · ");
}

export const AVAILABILITY_TITLE = "Disponibilidade no fornecedor";
export const AVAILABILITY_DISPLAY_ONLY_NOTE =
  "Apenas informativo: a disponibilidade não bloqueia nem libera vendas ou envios.";
export const AVAILABILITY_LOADING_NOTE = "Consultando a disponibilidade...";

export const stockStatusLabels: Record<PodStockStatus, string> = {
  [PodStockStatus.InStock]: "Em estoque",
  [PodStockStatus.OutOfStockReplenishable]: "Sem estoque, com reposição prevista",
  [PodStockStatus.OutOfStock]: "Sem estoque",
  [PodStockStatus.NonStockable]: "Sem controle de estoque",
  [PodStockStatus.NotSupported]: "Produto não reconhecido",
  [PodStockStatus.Unknown]: "Desconhecido",
};

export const stockStatusTones: Record<
  PodStockStatus,
  "success" | "warning" | "negative" | "neutral"
> = {
  [PodStockStatus.InStock]: "success",
  [PodStockStatus.OutOfStockReplenishable]: "warning",
  [PodStockStatus.OutOfStock]: "negative",
  [PodStockStatus.NonStockable]: "neutral",
  [PodStockStatus.NotSupported]: "negative",
  [PodStockStatus.Unknown]: "neutral",
};

export const stockRegionLabels: Record<string, string> = {
  "US-CA": "EUA e Canadá",
  EU: "Europa",
  UK: "Reino Unido",
  SA: "América do Sul",
  OC: "Oceania",
  AS: "Ásia",
  ROW: "Resto do mundo",
};

export const stockRegionLabel = (regionUid: string): string =>
  stockRegionLabels[regionUid] ?? regionUid;

export const GROUP_LINK_TITLE = "Vínculos em grupo com o fornecedor";
export const GROUP_LINK_LABEL = "Preparar vínculos em grupo";
export const GROUP_LINK_BUSY_LABEL = "Preparando...";
export const GROUP_LINK_NOTE =
  "Cria apenas vínculos em rascunho, para variações «Produção externa» sem vínculo e com um único produto candidato. Nada é verificado, nenhum destino é alterado e vínculos existentes não são sobrescritos. Cada variação é verificada depois, uma a uma.";
export const GROUP_LINK_NO_PROVIDER_NOTE = "Nenhum fornecedor de impressão ativo cadastrado.";
export const GROUP_LINK_LINKED_TITLE = "Vinculadas em rascunho";
export const GROUP_LINK_SKIPPED_TITLE = "Ignoradas";
export const GROUP_LINK_FAILED_TITLE = "Com falha";
export const GROUP_LINK_NONE_NOTE = "Nenhuma";
