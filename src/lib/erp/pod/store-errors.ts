import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import type { Failure } from "@/lib/shared/server-utils";

export const StoreMessage = {
  NotConfigured: "A loja Gelato não está configurada no servidor.",
  LoadFailed: "Não foi possível preparar a ligação à Gelato.",
  Auth: "A chave da Gelato não tem acesso à loja.",
  TemplateNotFound: "Template não encontrado na Gelato.",
  ProductNotFound: "O produto não existe na Gelato.",
  InvalidRequest: "A Gelato recusou os dados enviados.",
  RateLimited: "A Gelato limitou os pedidos. Aguarde e tente de novo.",
  UnknownOutcome: "Resultado desconhecido. Use 'Verificar na Gelato' antes de repetir.",
  ReadFailed: "Não foi possível consultar a Gelato. Tente de novo.",
  Unexpected: "Resposta inesperada da Gelato.",
  MultipleProducts: "Há mais de um produto com a mesma etiqueta na Gelato. Verifique no painel.",
  DeleteNotApplied: "A Gelato não removeu o produto. Tente de novo.",
  DeletePending: "A Gelato ainda não confirmou a remoção. Atualize o estado em instantes.",
  PrecheckBlocked: "Corrija os pontos assinalados antes de continuar.",
  FileUrlFailed: "Não foi possível preparar o acesso temporário à imagem de impressão.",
  RecordCreateFailed:
    "O produto foi criado na Gelato, mas o registo falhou. Use 'Verificar na Gelato' para recuperar.",
  LinksPending:
    "Produto criado, mas as variações ainda não foram vinculadas. Tente vincular de novo.",
  UidMismatch: "A Gelato devolveu um produto diferente do template. Nada foi vinculado.",
  StoreMismatch: "Este produto pertence a outra loja Gelato.",
  NotPublishable: "Este produto da loja Gelato não pode ser publicado agora.",
  ReconcileNotApplicable: "Este produto da loja Gelato não precisa de verificação de criação.",
  ReconcileNoneFound:
    "Nenhum produto com a etiqueta foi encontrado na Gelato. Confirme no painel e indique o motivo para marcar como falhado.",
  ReconcileInconclusive: "Não foi possível confirmar na Gelato. Confirme no painel da Gelato.",
  ReconcileInFlight: "A criação ainda está em andamento. Aguarde alguns minutos.",
  RemoteGone: "O produto já não existe na Gelato. Use excluir para encerrar o registo.",
  NoRemoteId: "Este produto ainda não tem identificação na Gelato.",
  ImageNotAllowed: "A imagem escolhida não cumpre os requisitos de impressão.",
  ContentInvalid: "O título ou a descrição não cumprem os limites da Gelato.",
  RecordRemoteFailed:
    "A Gelato aplicou a mudança, mas o registo falhou. Atualize o estado do produto.",
  UpdateDisabled:
    "A atualiza��o de produtos na Gelato est� desativada at� o contrato da Gelato ser confirmado.",
  UpdateVariantsChanged:
    "A Gelato alterou as varia��es ao atualizar. Atualize o estado e verifique o produto no painel.",
  TemplateVariantMissing: "A variação do template não foi encontrada.",
} as const;

const failure = (code: Failure["code"], message: string): Failure => ({
  ok: false,
  code,
  message,
});

export const storeFailure = failure;

const UNKNOWN_WRITE_CODES: ReadonlySet<PodErrorCode> = new Set([
  PodErrorCode.Timeout,
  PodErrorCode.Network,
  PodErrorCode.Unavailable,
  PodErrorCode.UnexpectedResponse,
  PodErrorCode.RateLimited,
]);

export function isUnknownWriteOutcome(error: unknown): boolean {
  if (!(error instanceof PodError)) return true;
  return UNKNOWN_WRITE_CODES.has(error.code);
}

export function isUnknownCreateOutcome(error: unknown): boolean {
  if (error instanceof PodError && error.code === PodErrorCode.RateLimited) return false;
  return isUnknownWriteOutcome(error);
}

export function storeErrorCode(error: unknown): string {
  return error instanceof PodError ? error.code : "unexpected_error";
}

export function mapStoreProviderError(
  error: unknown,
  write: boolean,
  notFoundMessage: string = StoreMessage.TemplateNotFound,
): Failure {
  if (!(error instanceof PodError)) {
    return failure("unavailable", write ? StoreMessage.UnknownOutcome : StoreMessage.ReadFailed);
  }
  switch (error.code) {
    case PodErrorCode.NotConfigured:
      return failure("invalid", StoreMessage.NotConfigured);
    case PodErrorCode.Auth:
      return failure("unavailable", StoreMessage.Auth);
    case PodErrorCode.NotFound:
      return failure("not_found", notFoundMessage);
    case PodErrorCode.InvalidRequest:
      return failure("invalid", StoreMessage.InvalidRequest);
    case PodErrorCode.RateLimited:
      return failure("unavailable", StoreMessage.RateLimited);
    case PodErrorCode.MultipleProducts:
    case PodErrorCode.MultipleOrders:
      return failure("conflict", StoreMessage.MultipleProducts);
    case PodErrorCode.UnexpectedResponse:
      return failure("unavailable", StoreMessage.Unexpected);
    default:
      return failure("unavailable", write ? StoreMessage.UnknownOutcome : StoreMessage.ReadFailed);
  }
}

export function isRemoteNotFound(error: unknown): boolean {
  return error instanceof PodError && error.code === PodErrorCode.NotFound;
}
