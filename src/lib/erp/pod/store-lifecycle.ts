import {
  mapVariantOptions,
  toStoreFilters,
  type VariantOptionInput,
} from "@/lib/erp/pod/option-mapping";
import { isDescriptionTooLong, storeDescriptionHtml } from "@/lib/erp/pod/store-description";
import {
  StoreMessage,
  isRemoteNotFound,
  isUnknownCreateOutcome,
  isUnknownWriteOutcome,
  mapStoreProviderError,
  storeErrorCode,
  storeFailure,
} from "@/lib/erp/pod/store-errors";
import {
  ImageCandidateStatus,
  STORE_PRINT_DPI,
  evaluateImageCandidate,
  isSelectableCandidate,
  type ImageCandidateEvaluation,
  type PrintAreaMm,
} from "@/lib/erp/pod/store-image-candidates";
import {
  STORE_TITLE_MAX,
  runStorePrecheck,
  type StoreIssue,
  type StorePrecheckResult,
  type StorePrecheckVariant,
} from "@/lib/erp/pod/store-precheck";
import type { StoreMappingEntry } from "@/lib/erp/pod/store-schemas";
import type { StoreRemoteVariantArg, StoreRpcPort } from "@/lib/erp/pod/store-rpc";
import { StoreState } from "@/lib/erp/pod/store-transitions";
import {
  GELATO_PUBLISH_VISIBLE,
  STORE_DELETE_POLL_ATTEMPTS,
  STORE_DELETE_POLL_INTERVAL_MS,
} from "@/lib/erp/pod/store/types";
import { GelatoUnconfirmed } from "@/lib/shared/pod/gelato/unconfirmed";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodStoreProduct, PodTemplate, PodTemplateVariant } from "@/lib/shared/pod/types";
import type { Failure } from "@/lib/shared/server-utils";

export type StoreProviderPort = Required<
  Pick<
    PodProvider,
    | "getProduct"
    | "getTemplate"
    | "createStoreProductFromTemplate"
    | "getStoreProduct"
    | "findStoreProductByTag"
    | "updateStoreProduct"
    | "publishStoreProduct"
    | "disconnectStoreProduct"
    | "deleteStoreProduct"
  >
>;

export function asStoreProvider(provider: PodProvider): StoreProviderPort | null {
  const {
    getTemplate,
    createStoreProductFromTemplate,
    getStoreProduct,
    findStoreProductByTag,
    updateStoreProduct,
    publishStoreProduct,
    disconnectStoreProduct,
    deleteStoreProduct,
  } = provider;
  if (
    !getTemplate ||
    !createStoreProductFromTemplate ||
    !getStoreProduct ||
    !findStoreProductByTag ||
    !updateStoreProduct ||
    !publishStoreProduct ||
    !disconnectStoreProduct ||
    !deleteStoreProduct
  ) {
    return null;
  }
  return {
    getProduct: (uid) => provider.getProduct(uid),
    getTemplate: (id) => getTemplate.call(provider, id),
    createStoreProductFromTemplate: (input) => createStoreProductFromTemplate.call(provider, input),
    getStoreProduct: (id) => getStoreProduct.call(provider, id),
    findStoreProductByTag: (tag) => findStoreProductByTag.call(provider, tag),
    updateStoreProduct: (id, patch) => updateStoreProduct.call(provider, id, patch),
    publishStoreProduct: (id, options) => publishStoreProduct.call(provider, id, options),
    disconnectStoreProduct: (id) => disconnectStoreProduct.call(provider, id),
    deleteStoreProduct: (id) => deleteStoreProduct.call(provider, id),
  };
}

export type StoreImageRow = {
  versionId: string;
  role: string;
  sortOrder: number;
  mime: string;
  widthPx: number | null;
  heightPx: number | null;
  storageKey: string;
  thumbKey: string | null;
};

export type StoreVariantRow = {
  variantId: string;
  supply: string;
  options: VariantOptionInput[];
  link: { provider: string; productUid: string } | null;
};

export type StoreProductContext = {
  title: string;
  description: string | null;
  images: StoreImageRow[];
  variants: StoreVariantRow[];
  alreadyCreated: boolean;
};

export type StoreResolvedMapping = {
  variantId: string;
  templateVariantId: string;
  expectedProductUid: string;
  placeholderName: string | null;
  areaMm: PrintAreaMm | null;
};

export type StoreEvaluation = {
  precheck: StorePrecheckResult;
  template: PodTemplate | null;
  templateFailure: Failure | null;
  resolved: StoreResolvedMapping[];
  imageEvaluation: ImageCandidateEvaluation | null;
};

export type StoreBlocked = Failure & { issues: StoreIssue[] };

export const STORE_CREATE_REREAD_ATTEMPTS = 6;
export const STORE_CREATE_REREAD_DELAY_MS = 1500;
export const STORE_REMOTE_MISSING_CODE = "remote_missing";

const ProviderCreate = { Created: "created", Unknown: "unknown_outcome" } as const;

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const storeDescriptionHash = (description: string | null | undefined, title: string) =>
  sha256Hex(storeDescriptionHtml(description, title));

const RANK: Readonly<Record<ImageCandidateStatus, number>> = {
  [ImageCandidateStatus.Pass]: 0,
  [ImageCandidateStatus.Warn]: 1,
  [ImageCandidateStatus.Fail]: 2,
};

export function evaluateStoreImage(
  images: readonly StoreImageRow[],
  imageVersionId: string | null,
  areas: readonly PrintAreaMm[],
  dpi: number = STORE_PRINT_DPI,
): ImageCandidateEvaluation | null {
  if (imageVersionId === null) return null;
  const row = images.find((image) => image.versionId === imageVersionId);
  const candidate = {
    versionId: imageVersionId,
    mime: row?.mime ?? "",
    widthPx: row?.widthPx ?? null,
    heightPx: row?.heightPx ?? null,
    belongsToProduct: row !== undefined,
  };
  const targets = areas.length > 0 ? areas : [{ widthMm: 0, heightMm: 0 }];
  const evaluations = targets.map((area) => evaluateImageCandidate(candidate, area, dpi));
  return evaluations.reduce((worst, current) =>
    RANK[current.status] > RANK[worst.status] ? current : worst,
  );
}

const firstPlaceholder = (variant: PodTemplateVariant) => variant.imagePlaceholders[0] ?? null;

export async function evaluateStoreInput(args: {
  provider: Pick<StoreProviderPort, "getTemplate" | "getProduct">;
  context: StoreProductContext;
  templateId: string;
  mapping: readonly StoreMappingEntry[];
  imageVersionId: string | null;
}): Promise<StoreEvaluation> {
  const { provider, context, mapping } = args;
  let template: PodTemplate | null = null;
  let templateFailure: Failure | null = null;
  try {
    template = await provider.getTemplate(args.templateId);
  } catch (error) {
    templateFailure = mapStoreProviderError(error, false);
  }

  const attributesByUid = new Map<string, Record<string, string> | null>();
  const attributesOf = async (productUid: string) => {
    if (!attributesByUid.has(productUid)) {
      try {
        const product = await provider.getProduct(productUid);
        attributesByUid.set(productUid, product.attributes ?? null);
      } catch {
        attributesByUid.set(productUid, null);
      }
    }
    return attributesByUid.get(productUid) ?? null;
  };

  const resolved: StoreResolvedMapping[] = [];
  const variants: StorePrecheckVariant[] = [];
  for (const entry of mapping) {
    const row = context.variants.find((item) => item.variantId === entry.variantId);
    const templateVariant = template?.variants.find((item) => item.id === entry.templateVariantId);
    if (!row || !templateVariant) {
      variants.push({
        variantId: entry.variantId,
        supplyExternal: row?.supply === "external",
        mapped: false,
        placeholderCount: 0,
        paperFilters: null,
        templateAttributes: null,
        linkConflict: false,
      });
      continue;
    }
    const placeholder = firstPlaceholder(templateVariant);
    const mapped = mapVariantOptions(row.options);
    resolved.push({
      variantId: entry.variantId,
      templateVariantId: entry.templateVariantId,
      expectedProductUid: templateVariant.productUid,
      placeholderName: placeholder?.name ?? null,
      areaMm: placeholder ? { widthMm: placeholder.widthMm, heightMm: placeholder.heightMm } : null,
    });
    variants.push({
      variantId: entry.variantId,
      supplyExternal: row.supply === "external",
      mapped: true,
      placeholderCount: templateVariant.imagePlaceholders.length,
      paperFilters:
        mapped.ok && mapped.unmapped.length === 0 ? toStoreFilters(mapped.attributeFilters) : null,
      templateAttributes: await attributesOf(templateVariant.productUid),
      linkConflict:
        row.link !== null &&
        (row.link.provider !== "gelato" || row.link.productUid !== templateVariant.productUid),
    });
  }

  const areas = resolved.flatMap((item) => (item.areaMm ? [item.areaMm] : []));
  const imageEvaluation = evaluateStoreImage(context.images, args.imageVersionId, areas);
  const precheck = runStorePrecheck({
    title: context.title,
    description: context.description,
    productImageCount: context.images.length,
    imageEvaluation,
    templateReadable: template !== null,
    alreadyCreated: context.alreadyCreated,
    variants,
  });
  return { precheck, template, templateFailure, resolved, imageEvaluation };
}

export function blockedFrom(precheck: StorePrecheckResult): StoreBlocked {
  return {
    ...storeFailure("invalid", StoreMessage.PrecheckBlocked),
    issues: precheck.blockers,
  };
}

export type StoreImageCandidateView = {
  versionId: string;
  role: string;
  sortOrder: number;
  mime: string;
  widthPx: number | null;
  heightPx: number | null;
  thumbKey: string | null;
  evaluation: ImageCandidateEvaluation;
  selectable: boolean;
};

export function buildImageCandidateViews(
  images: readonly StoreImageRow[],
  area: PrintAreaMm,
  dpi: number = STORE_PRINT_DPI,
): StoreImageCandidateView[] {
  return images.map((image) => {
    const evaluation = evaluateImageCandidate(
      {
        versionId: image.versionId,
        mime: image.mime,
        widthPx: image.widthPx,
        heightPx: image.heightPx,
        belongsToProduct: true,
      },
      area,
      dpi,
    );
    return {
      versionId: image.versionId,
      role: image.role,
      sortOrder: image.sortOrder,
      mime: image.mime,
      widthPx: image.widthPx,
      heightPx: image.heightPx,
      thumbKey: image.thumbKey,
      evaluation,
      selectable: isSelectableCandidate(evaluation),
    };
  });
}

export function matchRemoteVariants<
  T extends { templateVariantId: string; expectedProductUid: string },
>(
  refs: readonly T[],
  product: PodStoreProduct,
): (T & { remote: PodStoreProduct["variants"][number] | null })[] {
  const used = new Set<string>();
  return refs.map((ref) => {
    const remote =
      product.variants.find(
        (item) => item.productUid === ref.expectedProductUid && !used.has(item.id),
      ) ?? null;
    if (remote) used.add(remote.id);
    return { ...ref, remote };
  });
}

const remoteVariantArgs = (product: PodStoreProduct): StoreRemoteVariantArg[] =>
  product.variants.map((item) => ({
    gelatoVariantId: item.id,
    productUid: item.productUid,
    connectionStatus: item.connection,
  }));

const ERROR_CODE_PATTERN = /^[A-Za-z0-9_.:-]{1,80}$/;
const safeCode = (value: string | null): string | null =>
  value !== null && ERROR_CODE_PATTERN.test(value) ? value : null;

export type StoreDeps = {
  provider: StoreProviderPort;
  rpc: StoreRpcPort;
  sleep: (ms: number) => Promise<void>;
  updateConfirmed?: boolean;
  storeId?: string;
  now?: () => Date;
};

export type StoreCreateDeps = StoreDeps & {
  storeId: string;
  signFileUrl: (storageKey: string) => Promise<string | null>;
};

export type StoreRowRef = {
  id: string;
  version: number;
  state: string;
  templateId: string;
  correlationTag: string;
  gelatoProductId: string | null;
  op: string | null;
  opLeaseExpiresAt: string | null;
  linksSynced: boolean;
};

export type StoreVariantRef = {
  templateVariantId: string;
  expectedProductUid: string;
  gelatoVariantId: string | null;
  productUid: string | null;
};

async function completeCreatedVariants(
  deps: StoreDeps,
  refs: readonly { templateVariantId: string; expectedProductUid: string }[],
  product: PodStoreProduct,
): Promise<PodStoreProduct> {
  let current = product;
  const complete = (candidate: PodStoreProduct) =>
    matchRemoteVariants(refs, candidate).every((item) => item.remote !== null);
  for (
    let attempt = 0;
    attempt < STORE_CREATE_REREAD_ATTEMPTS && !complete(current);
    attempt += 1
  ) {
    await deps.sleep(STORE_CREATE_REREAD_DELAY_MS);
    try {
      current = await deps.provider.getStoreProduct(product.id);
    } catch {
      continue;
    }
  }
  return current;
}

export type StoreCreateOutcome =
  | {
      ok: true;
      id: string;
      version: number;
      state: typeof StoreState.Draft;
      linksSynced: boolean;
      warning: string | null;
    }
  | Failure
  | StoreBlocked;

export async function runStoreCreate(
  deps: StoreCreateDeps,
  context: StoreProductContext,
  input: {
    productId: string;
    templateId: string;
    mapping: readonly StoreMappingEntry[];
    imageVersionId: string;
  },
): Promise<StoreCreateOutcome> {
  const evaluation = await evaluateStoreInput({
    provider: deps.provider,
    context,
    templateId: input.templateId,
    mapping: input.mapping,
    imageVersionId: input.imageVersionId,
  });
  if (!evaluation.precheck.ok) return blockedFrom(evaluation.precheck);
  const placeholder = evaluation.resolved[0]?.placeholderName;
  const image = context.images.find((item) => item.versionId === input.imageVersionId);
  if (!evaluation.template || !placeholder || !image) {
    return storeFailure("invalid", StoreMessage.PrecheckBlocked);
  }

  const fileUrl = await deps.signFileUrl(image.storageKey);
  if (!fileUrl) return storeFailure("unavailable", StoreMessage.FileUrlFailed);

  const title = context.title.trim();
  const descriptionHtml = storeDescriptionHtml(context.description, title);
  const begin = await deps.rpc.beginCreate({
    productId: input.productId,
    templateId: input.templateId,
    storeId: deps.storeId,
    placeholder,
    imageVersionId: input.imageVersionId,
    mapping: evaluation.resolved.map((item) => ({
      variantId: item.variantId,
      templateVariantId: item.templateVariantId,
      expectedProductUid: item.expectedProductUid,
    })),
  });
  if (!begin.ok) return begin.failure;
  const { id, correlationTag } = begin.value;
  let version = begin.value.version;

  let result;
  try {
    result = await deps.provider.createStoreProductFromTemplate({
      templateId: input.templateId,
      title,
      descriptionHtml,
      tags: [correlationTag],
      variants: evaluation.resolved.map((item) => ({
        templateVariantId: item.templateVariantId,
        placeholders: [{ name: item.placeholderName ?? placeholder, fileUrl }],
      })),
    });
  } catch (error) {
    const unknown = isUnknownCreateOutcome(error);
    await deps.rpc.markCreateFailed({
      id,
      version,
      unknown,
      code: storeErrorCode(error),
      reason: null,
    });
    return mapStoreProviderError(error, true);
  }

  if (result.kind === ProviderCreate.Unknown) {
    await deps.rpc.markCreateFailed({
      id,
      version,
      unknown: true,
      code: ProviderCreate.Unknown,
      reason: null,
    });
    return storeFailure("unavailable", StoreMessage.UnknownOutcome);
  }

  const created = await completeCreatedVariants(deps, evaluation.resolved, result.product);
  const matched = matchRemoteVariants(evaluation.resolved, created);
  const record = await deps.rpc.recordCreate({
    id,
    version,
    gelatoProductId: created.id,
    gelatoStatus: created.status,
    title,
    descriptionHash: await sha256Hex(descriptionHtml),
    variants: matched.map((item) => ({
      templateVariantId: item.templateVariantId,
      gelatoVariantId: item.remote?.id ?? null,
      productUid: item.remote?.productUid ?? null,
      connectionStatus: item.remote?.connection ?? "unknown",
    })),
  });
  if (!record.ok) return storeFailure("unavailable", StoreMessage.RecordCreateFailed);
  version = record.value.version;
  if (!record.value.ok) return storeFailure("conflict", StoreMessage.UidMismatch);

  const link = await deps.rpc.linkVariants({ id, version });
  if (!link.ok) {
    return {
      ok: true,
      id,
      version,
      state: StoreState.Draft,
      linksSynced: false,
      warning: StoreMessage.LinksPending,
    };
  }
  return {
    ok: true,
    id,
    version: link.value.version,
    state: StoreState.Draft,
    linksSynced: link.value.linksSynced,
    warning: link.value.linksSynced ? null : StoreMessage.LinksPending,
  };
}

export type StoreStateOutcome = { ok: true; state: string; version: number } | Failure;

async function fillMissingVariants(
  deps: Pick<StoreDeps, "rpc"> & { provider: Pick<StoreProviderPort, "getStoreProduct"> },
  row: { id: string; version: number; gelatoProductId: string },
): Promise<{ ok: true; version: number } | Failure> {
  let product: PodStoreProduct;
  try {
    product = await deps.provider.getStoreProduct(row.gelatoProductId);
  } catch (error) {
    if (isRemoteNotFound(error)) return storeFailure("not_found", StoreMessage.RemoteGone);
    return mapStoreProviderError(error, false, StoreMessage.ProductNotFound);
  }
  const filled = await deps.rpc.recordRemote({
    id: row.id,
    version: row.version,
    gelatoStatus: product.status,
    errorCode: safeCode(product.publishingErrorCode),
    variants: remoteVariantArgs(product),
    source: "refresh",
  });
  return filled.ok ? { ok: true, version: filled.value.version } : filled.failure;
}

export async function runStoreLinkVariants(
  deps: Pick<StoreDeps, "rpc"> & { provider?: Pick<StoreProviderPort, "getStoreProduct"> },
  row: Pick<StoreRowRef, "id" | "version"> & {
    gelatoProductId?: string | null;
    variantsMissing?: boolean;
  },
): Promise<{ ok: true; linksSynced: boolean; version: number } | Failure> {
  const needsFill = row.variantsMissing && row.gelatoProductId && deps.provider;
  const filled =
    needsFill && deps.provider && row.gelatoProductId
      ? await fillMissingVariants(
          { rpc: deps.rpc, provider: deps.provider },
          { id: row.id, version: row.version, gelatoProductId: row.gelatoProductId },
        )
      : { ok: true as const, version: row.version };
  if (!filled.ok) return filled;
  const version = filled.version;
  const step = await deps.rpc.linkVariants({ id: row.id, version });
  if (!step.ok) return step.failure;
  return { ok: true, linksSynced: step.value.linksSynced, version: step.value.version };
}

const LIVE_REFRESH_STATES: readonly string[] = [
  StoreState.Draft,
  StoreState.Publishing,
  StoreState.Active,
  StoreState.PublishFailed,
  StoreState.Disconnected,
  StoreState.Deleting,
];

async function recordMissingProduct(deps: StoreDeps, row: StoreRowRef): Promise<Failure> {
  if (deps.storeId) {
    await deps.rpc.recordMissing({
      id: row.id,
      version: row.version,
      observedStoreId: deps.storeId,
      observedAt: (deps.now?.() ?? new Date()).toISOString(),
      source: "refresh",
    });
  }
  return storeFailure("not_found", StoreMessage.RemoteGone);
}

export async function runStoreRefresh(
  deps: StoreDeps,
  row: StoreRowRef,
): Promise<StoreStateOutcome> {
  if (!LIVE_REFRESH_STATES.includes(row.state)) {
    return storeFailure("invalid", StoreMessage.ReconcileNotApplicable);
  }
  if (!row.gelatoProductId) return storeFailure("invalid", StoreMessage.NoRemoteId);
  let product: PodStoreProduct;
  try {
    product = await deps.provider.getStoreProduct(row.gelatoProductId);
  } catch (error) {
    if (isRemoteNotFound(error)) return recordMissingProduct(deps, row);
    return mapStoreProviderError(error, false, StoreMessage.ProductNotFound);
  }
  const step = await deps.rpc.recordRemote({
    id: row.id,
    version: row.version,
    gelatoStatus: product.status,
    errorCode: safeCode(product.publishingErrorCode),
    variants: remoteVariantArgs(product),
    source: "refresh",
  });
  if (!step.ok) return step.failure;
  return { ok: true, state: step.value.state, version: step.value.version };
}

export type StoreReconcileOutcome =
  | { ok: true; outcome: "recovered"; state: string; version: number; linksSynced: boolean }
  | { ok: true; outcome: "marked_failed"; state: string; version: number }
  | { ok: true; outcome: "refreshed"; state: string; version: number }
  | Failure;

async function recoverFoundProduct(
  deps: StoreDeps,
  row: StoreRowRef,
  variants: readonly StoreVariantRef[],
  product: PodStoreProduct,
): Promise<StoreReconcileOutcome> {
  const matched = matchRemoteVariants(variants, product);
  const record = await deps.rpc.recordCreate({
    id: row.id,
    version: row.version,
    gelatoProductId: product.id,
    gelatoStatus: product.status,
    title: product.title.trim(),
    descriptionHash: await sha256Hex(product.descriptionHtml),
    variants: matched.map((item) => ({
      templateVariantId: item.templateVariantId,
      gelatoVariantId: item.remote?.id ?? null,
      productUid: item.remote?.productUid ?? null,
      connectionStatus: item.remote?.connection ?? "unknown",
    })),
  });
  if (!record.ok) return record.failure;
  if (!record.value.ok) return storeFailure("conflict", StoreMessage.UidMismatch);
  const link = await deps.rpc.linkVariants({ id: row.id, version: record.value.version });
  return {
    ok: true,
    outcome: "recovered",
    state: StoreState.Draft,
    version: link.ok ? link.value.version : record.value.version,
    linksSynced: link.ok ? link.value.linksSynced : false,
  };
}

export async function runStoreReconcile(
  deps: StoreDeps,
  row: StoreRowRef,
  variants: readonly StoreVariantRef[],
  reason: string | null,
  now: Date,
): Promise<StoreReconcileOutcome> {
  if (row.state !== StoreState.Creating && row.state !== StoreState.CreateUnknown) {
    const refreshed = await runStoreRefresh(deps, row);
    return refreshed.ok ? { ...refreshed, outcome: "refreshed" } : refreshed;
  }
  if (row.op && row.opLeaseExpiresAt && Date.parse(row.opLeaseExpiresAt) > now.getTime()) {
    return storeFailure("conflict", StoreMessage.ReconcileInFlight);
  }

  let lookup;
  try {
    lookup = await deps.provider.findStoreProductByTag(row.correlationTag);
  } catch (error) {
    return mapStoreProviderError(error, false, StoreMessage.ProductNotFound);
  }

  if (lookup.kind === "found") return recoverFoundProduct(deps, row, variants, lookup.product);

  if (reason === null) {
    return lookup.kind === "none_confirmed"
      ? storeFailure("not_found", StoreMessage.ReconcileNoneFound)
      : storeFailure("unavailable", StoreMessage.ReconcileInconclusive);
  }
  const marked = await deps.rpc.markCreateFailed({
    id: row.id,
    version: row.version,
    unknown: false,
    code: "absence_confirmed",
    reason,
  });
  if (!marked.ok) return marked.failure;
  return {
    ok: true,
    outcome: "marked_failed",
    state: marked.value.state,
    version: marked.value.version,
  };
}

export function contentIssue(title: string, description: string | null): string | null {
  const trimmed = title.trim();
  if (trimmed.length === 0 || trimmed.length > STORE_TITLE_MAX) return StoreMessage.ContentInvalid;
  if (isDescriptionTooLong(description)) return StoreMessage.ContentInvalid;
  return null;
}

async function failAction(
  deps: StoreDeps,
  row: { id: string },
  version: number,
  action: "publish" | "update" | "disconnect" | "delete",
  error: unknown,
  notFoundMessage: string,
): Promise<Failure> {
  await deps.rpc.finishAction({
    id: row.id,
    version,
    action,
    outcome: isUnknownWriteOutcome(error) ? "unknown" : "failed",
    code: storeErrorCode(error),
  });
  return mapStoreProviderError(error, true, notFoundMessage);
}

export async function runStorePublish(
  deps: StoreDeps,
  row: StoreRowRef,
  precheck: StorePrecheckResult,
): Promise<StoreStateOutcome | StoreBlocked> {
  if (!row.gelatoProductId) return storeFailure("invalid", StoreMessage.NoRemoteId);
  if (!precheck.ok) return blockedFrom(precheck);
  const begin = await deps.rpc.beginAction({
    id: row.id,
    version: row.version,
    action: "publish",
    reason: null,
  });
  if (!begin.ok) return begin.failure;
  let product: PodStoreProduct;
  try {
    product = await deps.provider.publishStoreProduct(row.gelatoProductId, {
      visible: GELATO_PUBLISH_VISIBLE,
    });
  } catch (error) {
    return failAction(
      deps,
      row,
      begin.value.version,
      "publish",
      error,
      StoreMessage.ProductNotFound,
    );
  }
  const remote = await deps.rpc.recordRemote({
    id: row.id,
    version: begin.value.version,
    gelatoStatus: product.status,
    errorCode: safeCode(product.publishingErrorCode),
    variants: remoteVariantArgs(product),
    source: "action",
  });
  if (!remote.ok) return storeFailure("unavailable", StoreMessage.RecordRemoteFailed);
  return { ok: true, state: remote.value.state, version: remote.value.version };
}

export async function runStoreUpdate(
  deps: StoreDeps,
  row: StoreRowRef,
  variants: readonly StoreVariantRef[],
  content: { title: string; description: string | null },
): Promise<StoreStateOutcome> {
  if (!(deps.updateConfirmed ?? GelatoUnconfirmed.StoreUpdateKeepsVariants)) {
    return storeFailure("unavailable", StoreMessage.UpdateDisabled);
  }
  if (!row.gelatoProductId) return storeFailure("invalid", StoreMessage.NoRemoteId);
  if (contentIssue(content.title, content.description) !== null) {
    return storeFailure("invalid", StoreMessage.ContentInvalid);
  }
  let current: PodStoreProduct;
  try {
    current = await deps.provider.getStoreProduct(row.gelatoProductId);
  } catch (error) {
    if (isRemoteNotFound(error)) return storeFailure("not_found", StoreMessage.RemoteGone);
    return mapStoreProviderError(error, false, StoreMessage.ProductNotFound);
  }
  const mismatch = current.variants.some((remote) => {
    const ref = variants.find((item) => item.gelatoVariantId === remote.id);
    return ref !== undefined && ref.productUid !== remote.productUid;
  });
  if (mismatch) return storeFailure("conflict", StoreMessage.UidMismatch);

  const begin = await deps.rpc.beginAction({
    id: row.id,
    version: row.version,
    action: "update",
    reason: null,
  });
  if (!begin.ok) return begin.failure;

  const title = content.title.trim();
  const descriptionHtml = storeDescriptionHtml(content.description, title);
  let updated: PodStoreProduct;
  try {
    updated = await deps.provider.updateStoreProduct(row.gelatoProductId, {
      title,
      descriptionHtml,
      tags: [...new Set([...current.tags, row.correlationTag])],
    });
  } catch (error) {
    return failAction(
      deps,
      row,
      begin.value.version,
      "update",
      error,
      StoreMessage.ProductNotFound,
    );
  }

  const lostVariants = updated.variants.length < current.variants.length;
  const recorded = await deps.rpc.recordUpdate({
    id: row.id,
    version: begin.value.version,
    title,
    descriptionHash: await sha256Hex(descriptionHtml),
  });
  if (!recorded.ok) return storeFailure("unavailable", StoreMessage.RecordRemoteFailed);
  const remote = await deps.rpc.recordRemote({
    id: row.id,
    version: recorded.value.version,
    gelatoStatus: updated.status,
    errorCode: safeCode(updated.publishingErrorCode),
    variants: remoteVariantArgs(updated),
    source: "action",
  });
  if (lostVariants) return storeFailure("conflict", StoreMessage.UpdateVariantsChanged);
  return remote.ok
    ? { ok: true, state: remote.value.state, version: remote.value.version }
    : { ok: true, state: recorded.value.state, version: recorded.value.version };
}

export async function runStoreDisconnect(
  deps: StoreDeps,
  row: StoreRowRef,
  reason: string | null,
): Promise<StoreStateOutcome> {
  if (!row.gelatoProductId) return storeFailure("invalid", StoreMessage.NoRemoteId);
  const begin = await deps.rpc.beginAction({
    id: row.id,
    version: row.version,
    action: "disconnect",
    reason,
  });
  if (!begin.ok) return begin.failure;
  let product: PodStoreProduct;
  try {
    product = await deps.provider.disconnectStoreProduct(row.gelatoProductId);
  } catch (error) {
    return failAction(
      deps,
      row,
      begin.value.version,
      "disconnect",
      error,
      StoreMessage.ProductNotFound,
    );
  }
  const remote = await deps.rpc.recordRemote({
    id: row.id,
    version: begin.value.version,
    gelatoStatus: product.status,
    errorCode: safeCode(product.publishingErrorCode),
    variants: remoteVariantArgs(product),
    source: "action",
  });
  if (!remote.ok) return storeFailure("unavailable", StoreMessage.RecordRemoteFailed);
  return { ok: true, state: remote.value.state, version: remote.value.version };
}

type GonePoll = "gone" | "present" | "unknown";

async function pollUntilGone(
  deps: StoreDeps,
  gelatoProductId: string,
  attempts: number,
): Promise<GonePoll> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await deps.sleep(STORE_DELETE_POLL_INTERVAL_MS);
    try {
      await deps.provider.getStoreProduct(gelatoProductId);
    } catch (error) {
      return isRemoteNotFound(error) ? "gone" : "unknown";
    }
  }
  return "present";
}

export async function runStoreDelete(
  deps: StoreDeps,
  row: StoreRowRef,
  reason: string | null,
): Promise<StoreStateOutcome> {
  const remoteId = row.gelatoProductId;
  if (!remoteId) return storeFailure("invalid", StoreMessage.NoRemoteId);
  const begin = await deps.rpc.beginAction({
    id: row.id,
    version: row.version,
    action: "delete",
    reason,
  });
  if (!begin.ok) return begin.failure;
  const version = begin.value.version;

  let gone: GonePoll;
  try {
    const result = await deps.provider.deleteStoreProduct(remoteId);
    if (result.kind === "not_applied") {
      await deps.rpc.finishAction({
        id: row.id,
        version,
        action: "delete",
        outcome: "failed",
        code: "delete_not_applied",
      });
      return storeFailure("unavailable", StoreMessage.DeleteNotApplied);
    }
    gone = await pollUntilGone(
      deps,
      remoteId,
      result.kind === "deleted" ? 1 : STORE_DELETE_POLL_ATTEMPTS,
    );
  } catch (error) {
    if (!isRemoteNotFound(error)) {
      return failAction(deps, row, version, "delete", error, StoreMessage.ProductNotFound);
    }
    gone = await pollUntilGone(deps, remoteId, 1);
  }

  if (gone !== "gone") {
    const pending = gone === "present";
    await deps.rpc.finishAction({
      id: row.id,
      version,
      action: "delete",
      outcome: "unknown",
      code: pending ? "delete_pending" : "delete_unconfirmed",
    });
    return storeFailure(
      "unavailable",
      pending ? StoreMessage.DeletePending : StoreMessage.UnknownOutcome,
    );
  }
  const finished = await deps.rpc.finishDelete({ id: row.id, version });
  if (!finished.ok) return finished.failure;
  return { ok: true, state: StoreState.Deleted, version: finished.value.version };
}

export async function runStoreAckImage(
  deps: Pick<StoreDeps, "rpc">,
  row: Pick<StoreRowRef, "id" | "version">,
  evaluation: ImageCandidateEvaluation | null,
  input: { imageVersionId: string; reason: string },
): Promise<StoreStateOutcome> {
  if (evaluation === null || !isSelectableCandidate(evaluation)) {
    return storeFailure("invalid", StoreMessage.ImageNotAllowed);
  }
  const step = await deps.rpc.ackImage({
    id: row.id,
    version: row.version,
    imageVersionId: input.imageVersionId,
    reason: input.reason,
  });
  if (!step.ok) return step.failure;
  return { ok: true, state: step.value.state, version: step.value.version };
}
