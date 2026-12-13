import type { ValueOf } from "@/lib/shared/enums";
import { PodErrorCode, isPodError } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodProduct } from "@/lib/shared/pod/types";
import { PodFailureKey, classifyPodFailure } from "./quote-refresh";

export const POD_SNAPSHOT_KEY = "provider_snapshot";
export const POD_SPEC_MAX_BYTES = 3800;

const JSONB_SPACING_PATTERN = /[:,]/g;

export function specTextBytes(spec: Record<string, unknown>): number {
  const text = JSON.stringify(spec);
  const spacing = text.match(JSONB_SPACING_PATTERN)?.length ?? 0;
  return new TextEncoder().encode(text).length + spacing;
}

export const PodInspectKind = {
  NotFound: "not_found",
  Auth: "auth",
  RateLimited: "rate_limited",
  Unavailable: "unavailable",
  Rejected: "rejected",
  NotConfigured: "not_configured",
} as const;
export type PodInspectKind = ValueOf<typeof PodInspectKind>;

export const podInspectMessages: Record<PodInspectKind, string> = {
  [PodInspectKind.NotFound]:
    "O fornecedor de impressão não conhece este identificador de produto. Confira o código.",
  [PodInspectKind.Auth]: "O fornecedor de impressão recusou as credenciais configuradas.",
  [PodInspectKind.RateLimited]:
    "O fornecedor de impressão limitou as consultas. Aguarde um pouco e tente de novo.",
  [PodInspectKind.Unavailable]:
    "O fornecedor de impressão está indisponível no momento. Tente de novo mais tarde.",
  [PodInspectKind.Rejected]: "O fornecedor de impressão recusou a consulta do produto.",
  [PodInspectKind.NotConfigured]:
    "A conexão com o fornecedor de impressão não está configurada ou o fornecedor está inativo.",
};

export const POD_PROVIDER_LOAD_FAILED_MESSAGE =
  "Não foi possível carregar o fornecedor de impressão.";

export const POD_LINK_NOT_VALIDATED_NOTE =
  "Vínculo salvo como rascunho, sem validação do produto no fornecedor.";

export type PodProductSnapshot = {
  attributes: Record<string, string>;
  widthMm: number | null;
  heightMm: number | null;
  orientation: string | null;
  isStockable: boolean | null;
  supportedCount: number | null;
  notSupportedCount: number | null;
};

export type PodProductView = {
  productUid: string;
  title: string | null;
  snapshot: PodProductSnapshot;
  supportedCountries: string[];
  notSupportedCountries: string[];
  proposedDestinations: string[];
  blockedDestinations: string[];
};

export type PodInspectFailure = { ok: false; kind: PodInspectKind; message: string };
export type PodInspectResult = { ok: true; product: PodProductView } | PodInspectFailure;

export function deriveDestinations(
  supported: readonly string[] | undefined,
  notSupported: readonly string[] | undefined,
): { proposed: string[]; blocked: string[] } {
  const blocked = [...new Set(notSupported ?? [])].sort();
  const blockedSet = new Set(blocked);
  const proposed = [...new Set(supported ?? [])].filter((code) => !blockedSet.has(code)).sort();
  return { proposed, blocked };
}

export function buildProductSnapshot(product: PodProduct): PodProductSnapshot {
  return {
    attributes: product.attributes ?? {},
    widthMm: product.dimensionsMm?.widthMm ?? null,
    heightMm: product.dimensionsMm?.heightMm ?? null,
    orientation: product.orientation ?? null,
    isStockable: product.isStockable ?? null,
    supportedCount: product.supportedCountries?.length ?? null,
    notSupportedCount: product.notSupportedCountries?.length ?? null,
  };
}

export function toProductView(product: PodProduct): PodProductView {
  const supportedCountries = product.supportedCountries ?? [];
  const notSupportedCountries = product.notSupportedCountries ?? [];
  const { proposed, blocked } = deriveDestinations(supportedCountries, notSupportedCountries);
  return {
    productUid: product.productUid,
    title: product.title,
    snapshot: buildProductSnapshot(product),
    supportedCountries,
    notSupportedCountries,
    proposedDestinations: proposed,
    blockedDestinations: blocked,
  };
}

export function classifyInspectError(error: unknown): PodInspectKind {
  if (isPodError(error) && error.code === PodErrorCode.NotFound) return PodInspectKind.NotFound;
  const failure = classifyPodFailure(error);
  if (failure.key === PodFailureKey.Auth) return PodInspectKind.Auth;
  if (failure.key === PodFailureKey.RateLimited) return PodInspectKind.RateLimited;
  if (failure.key === PodFailureKey.Rejected) return PodInspectKind.Rejected;
  return PodInspectKind.Unavailable;
}

export const inspectFailure = (kind: PodInspectKind): PodInspectFailure => ({
  ok: false,
  kind,
  message: podInspectMessages[kind],
});

export async function inspectPodProduct(
  provider: PodProvider,
  productUid: string,
): Promise<PodInspectResult> {
  try {
    const product = await provider.getProduct(productUid);
    return { ok: true, product: toProductView(product) };
  } catch (error) {
    return inspectFailure(classifyInspectError(error));
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function stringEntries(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!isRecord(value)) return result;
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") result[key] = item;
  }
  return result;
}

const numberOrNull = (value: unknown) => (typeof value === "number" ? value : null);

export function snapshotToJson(snapshot: PodProductSnapshot): Record<string, unknown> {
  return {
    attributes: snapshot.attributes,
    width_mm: snapshot.widthMm,
    height_mm: snapshot.heightMm,
    orientation: snapshot.orientation,
    is_stockable: snapshot.isStockable,
    supported_count: snapshot.supportedCount,
    not_supported_count: snapshot.notSupportedCount,
  };
}

export function readSnapshot(spec: unknown): PodProductSnapshot | null {
  if (!isRecord(spec)) return null;
  const raw = spec[POD_SNAPSHOT_KEY];
  if (!isRecord(raw)) return null;
  return {
    attributes: stringEntries(raw["attributes"]),
    widthMm: numberOrNull(raw["width_mm"]),
    heightMm: numberOrNull(raw["height_mm"]),
    orientation: typeof raw["orientation"] === "string" ? raw["orientation"] : null,
    isStockable: typeof raw["is_stockable"] === "boolean" ? raw["is_stockable"] : null,
    supportedCount: numberOrNull(raw["supported_count"]),
    notSupportedCount: numberOrNull(raw["not_supported_count"]),
  };
}

export function stripSnapshot(spec: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...spec };
  delete rest[POD_SNAPSHOT_KEY];
  return rest;
}

export function withSnapshot(
  spec: Record<string, unknown>,
  snapshot: PodProductSnapshot | null,
): Record<string, unknown> {
  const base = stripSnapshot(spec);
  if (!snapshot) return base;
  const next = { ...base, [POD_SNAPSHOT_KEY]: snapshotToJson(snapshot) };
  return specTextBytes(next) > POD_SPEC_MAX_BYTES ? base : next;
}

export type PodLinkPreparation =
  | { ok: false; kind: PodInspectKind; message: string }
  | {
      ok: true;
      spec: Record<string, unknown>;
      warning: string | null;
      warningKind: PodInspectKind | null;
    };

export type PodExistingLink = { productUid: string; spec: unknown } | null;

export async function prepareLinkSpec(input: {
  provider: PodProvider | null;
  productUid: string;
  spec: Record<string, unknown>;
  existing: PodExistingLink;
}): Promise<PodLinkPreparation> {
  const carried =
    input.existing && input.existing.productUid === input.productUid
      ? readSnapshot(input.existing.spec)
      : null;
  const unvalidated = (kind: PodInspectKind): PodLinkPreparation => ({
    ok: true,
    spec: withSnapshot(input.spec, carried),
    warning: `${podInspectMessages[kind]} ${POD_LINK_NOT_VALIDATED_NOTE}`,
    warningKind: kind,
  });
  if (!input.provider) return unvalidated(PodInspectKind.NotConfigured);
  try {
    const product = await input.provider.getProduct(input.productUid);
    return {
      ok: true,
      spec: withSnapshot(input.spec, buildProductSnapshot(product)),
      warning: null,
      warningKind: null,
    };
  } catch (error) {
    const kind = classifyInspectError(error);
    if (kind === PodInspectKind.NotFound) return inspectFailure(kind);
    return unvalidated(kind);
  }
}
