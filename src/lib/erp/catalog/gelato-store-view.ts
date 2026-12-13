import { dbErrorMessage } from "@/lib/shared/auth/errors";
import { can } from "@/lib/shared/auth/actions";
import type { AuthState } from "@/lib/shared/auth/types";
import {
  ImageCandidateStatus,
  ImageIssueCode,
  type ImageIssue,
} from "@/lib/erp/pod/store-image-candidates";
import { NeedsUpdateReason } from "@/lib/erp/pod/store-needs-update";
import { STORE_PERMISSIONS, StoreOperation } from "@/lib/erp/pod/store-permissions";
import { StoreIssueCode, type StoreIssue } from "@/lib/erp/pod/store-precheck";
import {
  PodStoreState,
  PodStoreVariantConnection,
  STORE_REASON_MIN,
} from "@/lib/erp/pod/store/types";
import {
  PodReadinessGap,
  podReadinessGapLabels,
  type PodCountryReadiness,
} from "@/lib/erp/pod/readiness";

export const GELATO_STORE_VIEW_REFETCH_MS = 5000;
export const GELATO_STORE_VIEW_REFETCH_DEADLINE_MS = 120000;
export const GELATO_STORE_REASON_MAX_LENGTH = 300;

export type StoreTone = "success" | "negative" | "warning" | "neutral";

export const STORE_CARD_TITLE = "Loja Gelato";
export const STORE_CARD_NOTE =
  "Cria o produto na loja da Gelato a partir de um template. O preço e o vínculo de cada variação continuam sendo passos manuais.";
export const STORE_CARD_LOAD_ERROR_TITLE = "Não foi possível carregar a loja Gelato";
export const STORE_CARD_EMPTY_NOTE = "Este produto ainda não foi criado na loja Gelato.";
export const STORE_CREATE_LABEL = "Criar na Gelato";
export const STORE_CREATE_NEEDS_VARIANTS_NOTE =
  "Cadastre ao menos uma variação de produção externa antes de criar na Gelato.";

export const STORE_ACTION_REFRESH_LABEL = "Atualizar estado";
export const STORE_ACTION_RECONCILE_LABEL = "Verificar na Gelato";
export const STORE_ACTION_PUBLISH_LABEL = "Publicar";
export const STORE_ACTION_UPDATE_LABEL = "Enviar alterações";
export const STORE_ACTION_DISCONNECT_LABEL = "Desconectar";
export const STORE_ACTION_DELETE_LABEL = "Excluir";
export const STORE_ACTION_LINK_LABEL = "Vincular variações";
export const STORE_ACTION_ACK_IMAGE_LABEL = "Marquei a imagem na Gelato";
export const STORE_LINK_SUCCESS = "Variações vinculadas.";
export const STORE_LINK_NOT_SYNCED = "As variações ainda não foram vinculadas. Tente de novo.";

export const STORE_STATUS_TITLE = "Estado";
export const STORE_STATUS_ERP_LABEL = "Estado no ERP";
export const STORE_STATUS_GELATO_LABEL = "Estado na Gelato";
export const STORE_STATUS_UNKNOWN_VALUE = "Não informado";
export const STORE_STATUS_LAST_ERROR_LABEL = "Último erro";
export const STORE_STATUS_LINKS_LABEL = "Vínculos das variações";
export const STORE_STATUS_LINKS_SYNCED = "Vinculadas";
export const STORE_STATUS_LINKS_PENDING = "Pendentes";
export const STORE_STATUS_OBSERVED_LABEL = "Última leitura da Gelato";
export const STORE_STATUS_WEBHOOK_LABEL = "Último aviso da Gelato";
export const STORE_STATUS_PRODUCT_ID_LABEL = "Produto na Gelato";
export const STORE_STATUS_TEMPLATE_ID_LABEL = "Template";
export const STORE_STATUS_NEVER = "Nunca";
export const STORE_STATUS_BUSY_NOTE =
  "Uma operação está em andamento. O estado é atualizado automaticamente.";
export const STORE_STATUS_UNKNOWN_NOTE =
  "O resultado da criação é desconhecido. Use «Verificar na Gelato» antes de repetir.";
export const STORE_NEEDS_UPDATE_LABEL = "Precisa de atualização na Gelato";
export const STORE_NEEDS_UPDATE_TITLE = "Diferenças em relação ao que está na Gelato";

export const STORE_VARIANTS_TITLE = "Variações";
export const STORE_VARIANTS_NOTE =
  "Verificar o vínculo, verificar o destino e definir o preço são passos manuais. Faça-os no cartão de produção externa de cada variação, na lista de variações.";
export const STORE_VARIANT_CONNECTION_LABEL = "Na Gelato";
export const STORE_VARIANT_LINK_LABEL = "Vínculo";
export const STORE_VARIANT_LINKED = "Vinculada";
export const STORE_VARIANT_NOT_LINKED = "Sem vínculo";
export const STORE_VARIANT_READY = "Sem pendências";
export const STORE_VARIANT_READINESS_LOADING = "Avaliando prontidão…";
export const STORE_VARIANT_READINESS_UNAVAILABLE =
  "A prontidão de venda não pôde ser avaliada para esta variação.";
export const STORE_VARIANT_READINESS_DENIED =
  "Sem permissão para ver custos e mercados; a prontidão de venda não é mostrada.";
export const STORE_VARIANT_UNKNOWN_LABEL = "Variação removida";
export const STORE_MANUAL_STEP_LINK = "Verificar o vínculo";
export const STORE_MANUAL_STEP_DESTINATION = "Verificar o destino";
export const STORE_MANUAL_STEP_PRICE = "Definir o preço e a cotação";
export const STORE_MANUAL_STEPS_TITLE = "Passos manuais pendentes";

export const STORE_CREATE_TITLE = "Criar produto na Gelato";
export const STORE_CREATE_DESCRIPTION =
  "O produto é criado como rascunho na Gelato, sem ficar visível na loja online. Nenhuma publicação acontece nesta etapa.";
export const STORE_CREATE_CONFIRM_LABEL = "Criar rascunho";
export const STORE_CREATE_SUCCESS = "Produto criado na Gelato como rascunho.";
export const STORE_TEMPLATE_STEP_TITLE = "1. Template";
export const STORE_TEMPLATE_SAVED_LABEL = "Templates salvos";
export const STORE_TEMPLATE_SAVED_PLACEHOLDER = "Escolha um template salvo";
export const STORE_TEMPLATE_ID_LABEL = "Template ID";
export const STORE_TEMPLATE_ID_HINT = "Pode colar outro ID; ele é validado ao ler o template.";
export const STORE_TEMPLATE_ID_INVALID = "ID do template inválido.";
export const STORE_TEMPLATE_READ_LABEL = "Ler template";
export const STORE_TEMPLATE_READ_BUSY = "Lendo…";
export const STORE_TEMPLATE_READ_FAILED = "Não foi possível ler o template.";
export const STORE_TEMPLATE_TITLE_LABEL = "Título";
export const STORE_TEMPLATE_VARIANT_LABEL = "Variação do template";
export const STORE_TEMPLATE_UID_LABEL = "Produto Gelato";
export const STORE_TEMPLATE_PLACEHOLDER_LABEL = "Área de imagem";
export const STORE_TEMPLATE_AREA_LABEL = "Área imprimível";
export const STORE_TEMPLATE_PX_LABEL = "Pixels necessários";
export const STORE_TEMPLATE_PLACEHOLDER_NONE = "Sem área de imagem";
export const STORE_TEMPLATE_PLACEHOLDER_MULTIPLE = "Mais de uma área de imagem";
export const STORE_TEMPLATE_NO_VARIANTS = "O template não tem variações.";
export const STORE_MAPPING_TITLE = "Variações do produto";
export const STORE_MAPPING_NOTE = "Escolha a variação do template que corresponde a cada variação.";
export const STORE_MAPPING_NONE_VALUE = "none";
export const STORE_MAPPING_NONE_LABEL = "Não incluir";
export const STORE_MAPPING_NOT_EXTERNAL_NOTE = "Não é de produção externa";
export const STORE_MAPPING_EMPTY_NOTE = "Escolha ao menos uma variação.";

export const STORE_IMAGE_STEP_TITLE = "2. Imagem de impressão";
export const STORE_IMAGE_GROUP_LABEL = "Imagens do produto";
export const STORE_IMAGE_NEEDS_MAPPING_NOTE =
  "Escolha uma variação do template para avaliar as imagens.";
export const STORE_IMAGE_EMPTY_NOTE = "Este produto não tem imagens na galeria.";
export const STORE_IMAGE_LOAD_FAILED = "Não foi possível avaliar as imagens.";
export const STORE_IMAGE_SIZE_LABEL = "Tamanho";
export const STORE_IMAGE_REQUIRED_LABEL = "Necessário";
export const STORE_IMAGE_SIZE_UNKNOWN = "Tamanho desconhecido";
export const STORE_IMAGE_ALT_PREFIX = "Imagem";
export const STORE_IMAGE_NO_THUMB = "Sem miniatura";

export const STORE_PRECHECK_STEP_TITLE = "3. Verificação";
export const STORE_PRECHECK_NEEDS_INPUT_NOTE =
  "Escolha o template, as variações e uma imagem para verificar.";
export const STORE_PRECHECK_LOADING = "Verificando…";
export const STORE_PRECHECK_FAILED = "Não foi possível verificar o produto.";
export const STORE_PRECHECK_OK = "Tudo certo para criar o rascunho.";
export const STORE_PRECHECK_BLOCKERS_TITLE = "Corrija antes de continuar";
export const STORE_PRECHECK_WARNINGS_TITLE = "Avisos";

export const STORE_CONFIRM_BUSY_LABEL = "Processando…";
export const STORE_REASON_LABEL = "Motivo";
export const STORE_REASON_REQUIRED_ERROR = "Indique o motivo.";
export const STORE_REASON_OPTIONAL_NOTE =
  "Se houver pedidos em produção para estas variações, o motivo é obrigatório e fica registrado.";
export const STORE_OPEN_ORDERS_TITLE = "Há pedidos em produção para estas variações";
export const STORE_OPEN_ORDERS_NOTE =
  "Continuar exige um motivo, que fica registrado. Os pedidos em produção não são cancelados.";
export const STORE_NAME_CONFIRM_LABEL = "Digite o nome do produto para confirmar";
export const STORE_NAME_CONFIRM_ERROR = "O nome digitado não confere.";

export const STORE_ACK_TITLE = "Marquei a imagem na Gelato";
export const STORE_ACK_DESCRIPTION =
  "Escolha a imagem do ERP que corresponde à que você colocou na Gelato. Isso zera o aviso de imagem.";
export const STORE_ACK_CONFIRM_LABEL = "Confirmar imagem";
export const STORE_ACK_SUCCESS = "Imagem confirmada.";
export const STORE_ACK_NEEDS_IMAGE_ERROR = "Escolha uma imagem adequada.";

export const StoreConfirmKind = {
  Publish: "publish",
  Update: "update",
  Refresh: "refresh",
  Reconcile: "reconcile",
  Disconnect: "disconnect",
  Delete: "delete",
} as const;
export type StoreConfirmKind = (typeof StoreConfirmKind)[keyof typeof StoreConfirmKind];

export const ReasonMode = { None: "none", Optional: "optional", Required: "required" } as const;
export type ReasonMode = (typeof ReasonMode)[keyof typeof ReasonMode];

export type StoreConfirmText = {
  title: string;
  description: string;
  confirmLabel: string;
  success: string;
  destructive: boolean;
  warnings: readonly string[];
  typeToConfirm: boolean;
};

export const storeConfirmText: Record<StoreConfirmKind, StoreConfirmText> = {
  [StoreConfirmKind.Publish]: {
    title: "Publicar na Gelato",
    description:
      "O produto será publicado na Gelato sem ficar visível na loja online. A visibilidade continua sendo uma decisão separada.",
    confirmLabel: STORE_ACTION_PUBLISH_LABEL,
    success: "Publicação pedida à Gelato.",
    destructive: false,
    warnings: [],
    typeToConfirm: false,
  },
  [StoreConfirmKind.Update]: {
    title: "Enviar alterações para a Gelato",
    description: "O título e a descrição atuais do ERP serão enviados para a Gelato.",
    confirmLabel: STORE_ACTION_UPDATE_LABEL,
    success: "Alterações enviadas à Gelato.",
    destructive: false,
    warnings: [
      "Edições feitas diretamente no painel da Gelato para o título e a descrição serão sobrescritas.",
      "A imagem não é reenviada. Se ela mudou, troque-a no painel da Gelato e use «Marquei a imagem na Gelato».",
    ],
    typeToConfirm: false,
  },
  [StoreConfirmKind.Refresh]: {
    title: "Atualizar estado",
    description: "O estado do produto será lido de novo na Gelato. Nada é alterado lá.",
    confirmLabel: STORE_ACTION_REFRESH_LABEL,
    success: "Estado atualizado.",
    destructive: false,
    warnings: [],
    typeToConfirm: false,
  },
  [StoreConfirmKind.Reconcile]: {
    title: "Verificar na Gelato",
    description:
      "Procura na Gelato o produto cuja criação teve resultado desconhecido. Se nada for encontrado, indique um motivo para marcar a criação como falhada.",
    confirmLabel: STORE_ACTION_RECONCILE_LABEL,
    success: "Verificação concluída.",
    destructive: false,
    warnings: [],
    typeToConfirm: false,
  },
  [StoreConfirmKind.Disconnect]: {
    title: "Desconectar da loja online",
    description:
      "As variações deixam de estar conectadas na Gelato e os vínculos verificados voltam para rascunho. O produto continua existindo na Gelato.",
    confirmLabel: STORE_ACTION_DISCONNECT_LABEL,
    success: "Produto desconectado.",
    destructive: true,
    warnings: [],
    typeToConfirm: false,
  },
  [StoreConfirmKind.Delete]: {
    title: "Excluir da Gelato",
    description:
      "O produto é removido da Gelato e os vínculos verificados voltam para rascunho. Esta ação não pode ser desfeita.",
    confirmLabel: STORE_ACTION_DELETE_LABEL,
    success: "Exclusão pedida à Gelato.",
    destructive: true,
    warnings: [],
    typeToConfirm: true,
  },
};

export function reasonModeFor(kind: StoreConfirmKind, state: string): ReasonMode {
  if (kind === StoreConfirmKind.Delete) {
    return state === PodStoreState.Active ? ReasonMode.Required : ReasonMode.Optional;
  }
  if (kind === StoreConfirmKind.Disconnect || kind === StoreConfirmKind.Reconcile) {
    return ReasonMode.Optional;
  }
  return ReasonMode.None;
}

export const isOpenOrdersMessage = (message: string): boolean =>
  message === dbErrorMessage("store_open_orders");

export const isReasonValid = (reason: string): boolean => reason.trim().length >= STORE_REASON_MIN;

export function isNameConfirmed(typed: string, name: string): boolean {
  return typed.trim().length > 0 && typed.trim() === name.trim();
}

export const storeStateLabels: Record<PodStoreState, string> = {
  [PodStoreState.Creating]: "Criando",
  [PodStoreState.CreateUnknown]: "Resultado desconhecido",
  [PodStoreState.CreateFailed]: "Falha ao criar",
  [PodStoreState.Draft]: "Rascunho",
  [PodStoreState.Publishing]: "Publicando",
  [PodStoreState.Active]: "Ativo",
  [PodStoreState.PublishFailed]: "Falha ao publicar",
  [PodStoreState.Disconnected]: "Desconectado",
  [PodStoreState.Deleting]: "Excluindo",
  [PodStoreState.Deleted]: "Excluído",
};

export const storeStateTones: Record<PodStoreState, StoreTone> = {
  [PodStoreState.Creating]: "neutral",
  [PodStoreState.CreateUnknown]: "warning",
  [PodStoreState.CreateFailed]: "negative",
  [PodStoreState.Draft]: "neutral",
  [PodStoreState.Publishing]: "neutral",
  [PodStoreState.Active]: "success",
  [PodStoreState.PublishFailed]: "negative",
  [PodStoreState.Disconnected]: "warning",
  [PodStoreState.Deleting]: "neutral",
  [PodStoreState.Deleted]: "neutral",
};

const isStoreState = (value: string): value is PodStoreState => value in storeStateLabels;

export const storeStateLabel = (state: string): string =>
  isStoreState(state) ? storeStateLabels[state] : state;

export const storeStateTone = (state: string): StoreTone =>
  isStoreState(state) ? storeStateTones[state] : "neutral";

const INACTIVE_STATES: readonly string[] = [PodStoreState.Deleted, PodStoreState.CreateFailed];

export const isActiveStoreRow = (state: string): boolean => !INACTIVE_STATES.includes(state);

const TRANSITIONAL_STATES: readonly string[] = [
  PodStoreState.Creating,
  PodStoreState.Publishing,
  PodStoreState.Deleting,
];

type PollRow = { state: string; op: string | null; opLeaseExpiresAt: string | null };

const hasLiveOp = (row: PollRow, nowMs: number): boolean =>
  row.op !== null && row.opLeaseExpiresAt !== null && Date.parse(row.opLeaseExpiresAt) > nowMs;

export function isStoreRowBusy(row: PollRow, nowMs: number): boolean {
  return TRANSITIONAL_STATES.includes(row.state) || hasLiveOp(row, nowMs);
}

export function storeViewRefetchInterval(
  rows: readonly PollRow[],
  elapsedMs: number,
  nowMs: number,
): number | false {
  const pending = rows.some((row) => isActiveStoreRow(row.state) && isStoreRowBusy(row, nowMs));
  if (!pending) return false;
  return elapsedMs < GELATO_STORE_VIEW_REFETCH_DEADLINE_MS ? GELATO_STORE_VIEW_REFETCH_MS : false;
}

export const StoreRowAction = {
  Publish: "publish",
  Update: "update",
  Refresh: "refresh",
  Reconcile: "reconcile",
  Disconnect: "disconnect",
  Delete: "delete",
  LinkVariants: "link_variants",
  AckImage: "ack_image",
} as const;
export type StoreRowAction = (typeof StoreRowAction)[keyof typeof StoreRowAction];

export type StoreActionInput = {
  state: string;
  linksSynced: boolean;
  hasRemoteId: boolean;
  busy: boolean;
  needsUpdateReasons: readonly string[];
  allowed: (operation: StoreOperation) => boolean;
};

const STATES_PUBLISH: readonly string[] = [PodStoreState.Draft, PodStoreState.PublishFailed];
const STATES_UPDATE: readonly string[] = [
  PodStoreState.Draft,
  PodStoreState.Active,
  PodStoreState.PublishFailed,
];
const STATES_DELETE: readonly string[] = [
  PodStoreState.Draft,
  PodStoreState.Active,
  PodStoreState.PublishFailed,
  PodStoreState.Disconnected,
  PodStoreState.Deleting,
];
const STATES_REFRESH: readonly string[] = [
  PodStoreState.Draft,
  PodStoreState.Publishing,
  PodStoreState.Active,
  PodStoreState.PublishFailed,
  PodStoreState.Disconnected,
  PodStoreState.Deleting,
];
const STATES_RECONCILE: readonly string[] = [PodStoreState.Creating, PodStoreState.CreateUnknown];

export function storeActionAvailability(input: StoreActionInput): Record<StoreRowAction, boolean> {
  const { state, allowed } = input;
  const idle = !input.busy;
  const live = input.hasRemoteId;
  return {
    [StoreRowAction.Publish]:
      idle &&
      live &&
      input.linksSynced &&
      STATES_PUBLISH.includes(state) &&
      allowed(StoreOperation.Publish),
    [StoreRowAction.Update]:
      idle && live && STATES_UPDATE.includes(state) && allowed(StoreOperation.Update),
    [StoreRowAction.Refresh]:
      live && STATES_REFRESH.includes(state) && allowed(StoreOperation.Refresh),
    [StoreRowAction.Reconcile]:
      STATES_RECONCILE.includes(state) && allowed(StoreOperation.Reconcile),
    [StoreRowAction.Disconnect]:
      idle && live && STATES_UPDATE.includes(state) && allowed(StoreOperation.Disconnect),
    [StoreRowAction.Delete]:
      idle && live && STATES_DELETE.includes(state) && allowed(StoreOperation.Delete),
    [StoreRowAction.LinkVariants]:
      idle &&
      !input.linksSynced &&
      STATES_REFRESH.includes(state) &&
      allowed(StoreOperation.LinkVariants),
    [StoreRowAction.AckImage]:
      idle &&
      input.needsUpdateReasons.includes(NeedsUpdateReason.Image) &&
      STATES_UPDATE.includes(state) &&
      allowed(StoreOperation.AckImage),
  };
}

export const canStoreOperation = (
  auth: Pick<AuthState, "actions">,
  operation: StoreOperation,
): boolean => STORE_PERMISSIONS[operation].every((action) => can(auth, action));

export const needsUpdateReasonLabels: Record<NeedsUpdateReason, string> = {
  [NeedsUpdateReason.Title]: "Título",
  [NeedsUpdateReason.Description]: "Descrição",
  [NeedsUpdateReason.Image]: "Imagem",
};

export const connectionLabels: Record<PodStoreVariantConnection, string> = {
  [PodStoreVariantConnection.Pending]: "Pendente",
  [PodStoreVariantConnection.Created]: "Criada",
  [PodStoreVariantConnection.Connected]: "Conectada",
  [PodStoreVariantConnection.NotConnected]: "Desconectada",
  [PodStoreVariantConnection.Ignored]: "Ignorada",
  [PodStoreVariantConnection.Unknown]: "Desconhecida",
};

export const connectionLabel = (value: string): string =>
  value in connectionLabels ? connectionLabels[value as PodStoreVariantConnection] : value;

export const imageStatusLabels: Record<ImageCandidateStatus, string> = {
  [ImageCandidateStatus.Pass]: "Adequada",
  [ImageCandidateStatus.Fail]: "Não serve",
  [ImageCandidateStatus.Warn]: "Com aviso",
};

export const imageStatusTones: Record<ImageCandidateStatus, StoreTone> = {
  [ImageCandidateStatus.Pass]: "success",
  [ImageCandidateStatus.Fail]: "negative",
  [ImageCandidateStatus.Warn]: "warning",
};

export const formatPx = (width: number | null, height: number | null): string =>
  width === null || height === null ? STORE_IMAGE_SIZE_UNKNOWN : `${width} × ${height} px`;

const roundMm = (value: number): string => String(Math.round(value * 10) / 10);

export const formatAreaMm = (widthMm: number, heightMm: number): string =>
  `${roundMm(widthMm)} × ${roundMm(heightMm)} mm`;

export function imageIssueText(issue: ImageIssue, dpi: number): string {
  switch (issue.code) {
    case ImageIssueCode.NotInProduct:
      return "A imagem não pertence a este produto.";
    case ImageIssueCode.Format:
      return "Formato não aceito; use JPEG ou PNG.";
    case ImageIssueCode.WidthBelow:
      return `Largura ${issue.actualPx ?? "?"} px; mínimo ${issue.requiredPx ?? "?"} px a ${dpi} DPI.`;
    case ImageIssueCode.HeightBelow:
      return `Altura ${issue.actualPx ?? "?"} px; mínimo ${issue.requiredPx ?? "?"} px a ${dpi} DPI.`;
    case ImageIssueCode.Aspect:
      return "Proporção diferente da área de impressão; pode haver cortes ou margens.";
    case ImageIssueCode.Orientation:
      return "Orientação diferente da área de impressão.";
    case ImageIssueCode.DimensionsMissing:
      return "Dimensões da imagem desconhecidas.";
    case ImageIssueCode.AreaInvalid:
      return "A área de impressão do template é inválida.";
    default:
      return issue.code;
  }
}

export const imageIssueLines = (issues: readonly ImageIssue[], dpi: number): string[] =>
  issues.map((issue) => imageIssueText(issue, dpi));

export const storeIssueLabels: Record<StoreIssueCode, string> = {
  [StoreIssueCode.NoImage]: "O produto não tem imagens.",
  [StoreIssueCode.ImageNotSelected]: "Escolha a imagem de impressão.",
  [StoreIssueCode.ImageInvalid]: "A imagem escolhida não cumpre os requisitos de impressão.",
  [StoreIssueCode.ImageWarning]: "A imagem escolhida tem avisos.",
  [StoreIssueCode.NoTitle]: "O produto precisa de um nome.",
  [StoreIssueCode.TitleTooLong]: "O nome do produto é longo demais para a Gelato.",
  [StoreIssueCode.DescriptionEmpty]: "A descrição está vazia; o produto será criado sem descrição.",
  [StoreIssueCode.DescriptionTooLong]: "A descrição é longa demais para a Gelato.",
  [StoreIssueCode.TemplateUnreadable]: "Não foi possível ler o template.",
  [StoreIssueCode.PlaceholderMissing]: "O template não tem área de imagem para esta variação.",
  [StoreIssueCode.PlaceholderMultiple]: "O template tem mais de uma área de imagem.",
  [StoreIssueCode.VariantUnmapped]: "Falta escolher a variação do template.",
  [StoreIssueCode.VariantNotExternal]: "A variação não é de produção externa.",
  [StoreIssueCode.PaperMismatch]: "O papel da variação não corresponde ao do template.",
  [StoreIssueCode.LinkConflict]: "A variação já está vinculada a outro produto.",
  [StoreIssueCode.AlreadyCreated]: "Este produto já foi criado na Gelato com este template.",
  [StoreIssueCode.NoVariants]: "Escolha ao menos uma variação.",
};

export function storeIssueLine(
  issue: StoreIssue,
  variantLabel: (variantId: string) => string,
  dpi: number,
): string {
  const base = storeIssueLabels[issue.code];
  const prefix = issue.variantId ? `${variantLabel(issue.variantId)}: ` : "";
  const detail = imageIssueLines(issue.imageIssues, dpi).join(" ");
  return `${prefix}${base}${detail ? ` ${detail}` : ""}`;
}

export type MappingVariant = { id: string; external: boolean };

export function suggestMapping(
  variants: readonly MappingVariant[],
  templateVariantIds: readonly string[],
): Record<string, string> {
  const external = variants.filter((item) => item.external);
  const onlyTemplate = templateVariantIds.length === 1 ? templateVariantIds[0] : undefined;
  const onlyVariant = external.length === 1 ? external[0] : undefined;
  return onlyTemplate && onlyVariant ? { [onlyVariant.id]: onlyTemplate } : {};
}

export function buildMappingPayload(
  variants: readonly MappingVariant[],
  mapping: Readonly<Record<string, string>>,
): { variantId: string; templateVariantId: string }[] {
  return variants.flatMap((variant) => {
    const templateVariantId = mapping[variant.id];
    return templateVariantId ? [{ variantId: variant.id, templateVariantId }] : [];
  });
}

export const firstMappedTemplateVariant = (
  mapping: readonly { templateVariantId: string }[],
): string | null => mapping[0]?.templateVariantId ?? null;

export type CreateReadiness = {
  mappingCount: number;
  imageVersionId: string;
  precheckLoading: boolean;
  precheckOk: boolean | null;
  busy: boolean;
};

export const canConfirmCreate = (input: CreateReadiness): boolean =>
  !input.busy &&
  input.mappingCount > 0 &&
  input.imageVersionId !== "" &&
  !input.precheckLoading &&
  input.precheckOk === true;

export function readinessGapUnion(countries: readonly PodCountryReadiness[]): PodReadinessGap[] {
  const seen = new Set<PodReadinessGap>();
  for (const country of countries) for (const gap of country.gaps) seen.add(gap);
  return [...seen];
}

export const readinessGapLines = (gaps: readonly PodReadinessGap[]): string[] =>
  gaps.map((gap) => podReadinessGapLabels[gap]);

const PRICE_GAPS: readonly PodReadinessGap[] = [
  PodReadinessGap.QuoteMissing,
  PodReadinessGap.QuoteExpired,
  PodReadinessGap.QuoteCostPending,
  PodReadinessGap.CurrencyMismatch,
];

export function manualStepsFor(gaps: readonly PodReadinessGap[]): string[] {
  const steps: string[] = [];
  if (gaps.includes(PodReadinessGap.LinkNotVerified)) steps.push(STORE_MANUAL_STEP_LINK);
  if (gaps.includes(PodReadinessGap.DestinationNotVerified)) {
    steps.push(STORE_MANUAL_STEP_DESTINATION);
  }
  if (gaps.some((gap) => PRICE_GAPS.includes(gap))) steps.push(STORE_MANUAL_STEP_PRICE);
  return steps;
}

export function formatStoreTime(value: string | null): string {
  if (!value) return STORE_STATUS_NEVER;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return STORE_STATUS_NEVER;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}
