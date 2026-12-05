import type { Json } from "@/lib/shared/supabase/database.types";
import { QuoteEnvironment, QuoteSource } from "@/lib/shared/markets/pricing-types";
import { normalizePrintSpec, PRINT_FORMATS, PRINT_ORIENTATIONS } from "@/lib/erp/pod/file-spec";
import type { PrintFormat, PrintOrientation } from "@/lib/erp/pod/file-spec";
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
