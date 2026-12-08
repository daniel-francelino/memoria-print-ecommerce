import { createServerFn } from "@tanstack/react-start";
import { requireAllActions } from "@/lib/erp/pod/guards";
import {
  loadImageRows,
  loadProductContext,
  loadStoreRow,
  loadStoreViews,
  toRowRef,
  toVariantRef,
  type StoreProductDbRow,
  type StoreVariantDbRow,
} from "@/lib/erp/pod/store-context";
import { StoreMessage, mapStoreProviderError, storeFailure } from "@/lib/erp/pod/store-errors";
import type { ImageCandidateEvaluation, PrintAreaMm } from "@/lib/erp/pod/store-image-candidates";
import {
  buildImageCandidateViews,
  evaluateStoreImage,
  evaluateStoreInput,
  runStoreAckImage,
  runStoreCreate,
  runStoreDelete,
  runStoreDisconnect,
  runStoreLinkVariants,
  runStorePublish,
  runStoreReconcile,
  runStoreRefresh,
  runStoreUpdate,
  type StoreBlocked,
  type StoreCreateOutcome,
  type StoreDeps,
  type StoreImageCandidateView,
  type StoreProviderPort,
  type StoreReconcileOutcome,
  type StoreStateOutcome,
} from "@/lib/erp/pod/store-lifecycle";
import { STORE_PERMISSIONS, StoreOperation } from "@/lib/erp/pod/store-permissions";
import type { StorePrecheckResult } from "@/lib/erp/pod/store-precheck";
import { makeStoreRpc } from "@/lib/erp/pod/store-rpc";
import {
  storeAckImageInput,
  storeCreateInput,
  storeImageCandidatesInput,
  storePrecheckInput,
  storeProductRefInput,
  storeReasonInput,
  storeReconcileInput,
  storeRefInput,
  storeTemplateInput,
  storeVersionInput,
} from "@/lib/erp/pod/store-schemas";
import type { StoreProductView } from "@/lib/erp/pod/store-view-types";
import { GELATO_KNOWN_TEMPLATES } from "@/lib/erp/pod/store/templates";
import { GELATO_STORE_THUMB_URL_SECONDS } from "@/lib/erp/pod/store/types";
import type { Caller } from "@/lib/shared/auth/server-guards";
import { signUrls } from "@/lib/shared/media/signing";
import type { PodTemplate } from "@/lib/shared/pod/types";
import { denied, type Failure, type Result } from "@/lib/shared/server-utils";

const guard = (operation: StoreOperation) => requireAllActions(STORE_PERMISSIONS[operation]);

type StoreRuntime = {
  provider: StoreProviderPort;
  storeId: string;
  sign: (key: string) => Promise<string | null>;
};

async function resolveStore(caller: Pick<Caller, "supabase">): Promise<StoreRuntime | Failure> {
  const loader = await import("./store-provider.server");
  const loaded = await loader.loadStoreProvider(caller);
  if (loaded.kind === loader.StoreProviderLoadKind.Ok) {
    return { provider: loaded.provider, storeId: loaded.storeId, sign: loader.signStoreFileUrl };
  }
  return loaded.kind === loader.StoreProviderLoadKind.NotConfigured
    ? storeFailure("invalid", StoreMessage.NotConfigured)
    : storeFailure("unavailable", StoreMessage.LoadFailed);
}

const isFailure = (value: StoreRuntime | Failure): value is Failure => "ok" in value;

const depsOf = (caller: Pick<Caller, "supabase">, runtime: StoreRuntime): StoreDeps => ({
  provider: runtime.provider,
  storeId: runtime.storeId,
  rpc: makeStoreRpc(caller),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

type LoadedRow = { row: StoreProductDbRow; variants: StoreVariantDbRow[] };

async function loadOwnedRow(
  caller: Pick<Caller, "supabase">,
  id: string,
  storeId: string,
): Promise<({ ok: true } & LoadedRow) | Failure> {
  const loaded = await loadStoreRow(caller, id);
  if (!loaded.ok) return loaded;
  if (loaded.value.row.store_id !== storeId) {
    return storeFailure("conflict", StoreMessage.StoreMismatch);
  }
  return { ok: true, ...loaded.value };
}

const areasOf = (template: PodTemplate, variants: readonly StoreVariantDbRow[]): PrintAreaMm[] =>
  variants.flatMap((variant) => {
    const placeholder = template.variants.find((item) => item.id === variant.template_variant_id)
      ?.imagePlaceholders[0];
    return placeholder ? [{ widthMm: placeholder.widthMm, heightMm: placeholder.heightMm }] : [];
  });

export const listGelatoTemplates = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ templates: { id: string; label: string }[] }>> => {
    const caller = await guard(StoreOperation.ListTemplates);
    if (!caller) return denied;
    return { ok: true, templates: [...GELATO_KNOWN_TEMPLATES] };
  },
);

export const inspectGelatoTemplate = createServerFn({ method: "POST" })
  .validator(storeTemplateInput)
  .handler(async ({ data }): Promise<Result<{ template: PodTemplate }>> => {
    const caller = await guard(StoreOperation.InspectTemplate);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    try {
      return { ok: true, template: await runtime.provider.getTemplate(data.templateId) };
    } catch (error) {
      return mapStoreProviderError(error, false);
    }
  });

export type StoreImageCandidateOutput = Omit<StoreImageCandidateView, "thumbKey"> & {
  thumbUrl: string | null;
};

export const listStoreImageCandidates = createServerFn({ method: "POST" })
  .validator(storeImageCandidatesInput)
  .handler(async ({ data }): Promise<Result<{ candidates: StoreImageCandidateOutput[] }>> => {
    const caller = await guard(StoreOperation.ListImageCandidates);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;

    let template: PodTemplate;
    try {
      template = await runtime.provider.getTemplate(data.templateId);
    } catch (error) {
      return mapStoreProviderError(error, false);
    }
    const placeholders = template.variants.find(
      (item) => item.id === data.templateVariantId,
    )?.imagePlaceholders;
    const placeholder = placeholders?.length === 1 ? placeholders[0] : undefined;
    if (!placeholder) return storeFailure("invalid", StoreMessage.TemplateVariantMissing);

    const images = await loadImageRows(caller, data.productId);
    if (!images.ok) return images;
    const views = buildImageCandidateViews(images.value, {
      widthMm: placeholder.widthMm,
      heightMm: placeholder.heightMm,
    });
    const thumbs = await signUrls(
      caller,
      views.map((view) => view.thumbKey),
      GELATO_STORE_THUMB_URL_SECONDS,
    );
    return {
      ok: true,
      candidates: views.map(({ thumbKey, ...view }) => ({
        ...view,
        thumbUrl: thumbKey ? (thumbs.get(thumbKey) ?? null) : null,
      })),
    };
  });

export const runStorePrecheck = createServerFn({ method: "POST" })
  .validator(storePrecheckInput)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ precheck: StorePrecheckResult; imageEvaluation: ImageCandidateEvaluation | null }>
    > => {
      const caller = await guard(StoreOperation.Precheck);
      if (!caller) return denied;
      const runtime = await resolveStore(caller);
      if (isFailure(runtime)) return runtime;
      const context = await loadProductContext(caller, {
        productId: data.productId,
        templateId: data.templateId,
        variantIds: data.mapping.map((item) => item.variantId),
      });
      if (!context.ok) return context;
      const evaluation = await evaluateStoreInput({
        provider: runtime.provider,
        context: context.value,
        templateId: data.templateId,
        mapping: data.mapping,
        imageVersionId: data.imageVersionId,
      });
      return {
        ok: true,
        precheck: evaluation.precheck,
        imageEvaluation: evaluation.imageEvaluation,
      };
    },
  );

export const createGelatoStoreProduct = createServerFn({ method: "POST" })
  .validator(storeCreateInput)
  .handler(async ({ data }): Promise<StoreCreateOutcome> => {
    const caller = await guard(StoreOperation.Create);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const context = await loadProductContext(caller, {
      productId: data.productId,
      templateId: data.templateId,
      variantIds: data.mapping.map((item) => item.variantId),
    });
    if (!context.ok) return context;
    return runStoreCreate(
      { ...depsOf(caller, runtime), storeId: runtime.storeId, signFileUrl: runtime.sign },
      context.value,
      data,
    );
  });

export const getStoreProductView = createServerFn({ method: "GET" })
  .validator(storeProductRefInput)
  .handler(async ({ data }): Promise<Result<{ products: StoreProductView[] }>> => {
    const caller = await guard(StoreOperation.View);
    if (!caller) return denied;
    const views = await loadStoreViews(caller, data.productId);
    if (!views.ok) return views;
    return { ok: true, products: views.value };
  });

export const refreshStoreProduct = createServerFn({ method: "POST" })
  .validator(storeRefInput)
  .handler(async ({ data }): Promise<StoreStateOutcome> => {
    const caller = await guard(StoreOperation.Refresh);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    return runStoreRefresh(depsOf(caller, runtime), toRowRef(loaded.row));
  });

export const reconcileStoreProduct = createServerFn({ method: "POST" })
  .validator(storeReconcileInput)
  .handler(async ({ data }): Promise<StoreReconcileOutcome> => {
    const caller = await guard(StoreOperation.Reconcile);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    return runStoreReconcile(
      depsOf(caller, runtime),
      toRowRef(loaded.row),
      loaded.variants.map(toVariantRef),
      data.reason ?? null,
      new Date(),
    );
  });

export const linkStoreVariants = createServerFn({ method: "POST" })
  .validator(storeVersionInput)
  .handler(async ({ data }): Promise<Result<{ linksSynced: boolean; version: number }>> => {
    const caller = await guard(StoreOperation.LinkVariants);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    return runStoreLinkVariants(depsOf(caller, runtime), {
      id: data.id,
      version: data.version,
      gelatoProductId: loaded.row.gelato_product_id,
      variantsMissing: loaded.variants.some((item) => item.gelato_variant_id === null),
    });
  });

export const publishStoreProduct = createServerFn({ method: "POST" })
  .validator(storeVersionInput)
  .handler(async ({ data }): Promise<StoreStateOutcome | StoreBlocked> => {
    const caller = await guard(StoreOperation.Publish);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    const context = await loadProductContext(caller, {
      productId: loaded.row.product_id,
      templateId: loaded.row.template_id,
      variantIds: loaded.variants.map((item) => item.variant_id),
    });
    if (!context.ok) return context;
    const evaluation = await evaluateStoreInput({
      provider: runtime.provider,
      context: { ...context.value, alreadyCreated: false },
      templateId: loaded.row.template_id,
      mapping: loaded.variants.map((item) => ({
        variantId: item.variant_id,
        templateVariantId: item.template_variant_id,
      })),
      imageVersionId: loaded.row.image_version_id,
    });
    return runStorePublish(
      depsOf(caller, runtime),
      { ...toRowRef(loaded.row), version: data.version },
      evaluation.precheck,
    );
  });

export const updateStoreProduct = createServerFn({ method: "POST" })
  .validator(storeVersionInput)
  .handler(async ({ data }): Promise<StoreStateOutcome> => {
    const caller = await guard(StoreOperation.Update);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    const context = await loadProductContext(caller, {
      productId: loaded.row.product_id,
      templateId: loaded.row.template_id,
      variantIds: loaded.variants.map((item) => item.variant_id),
    });
    if (!context.ok) return context;
    return runStoreUpdate(
      depsOf(caller, runtime),
      { ...toRowRef(loaded.row), version: data.version },
      loaded.variants.map(toVariantRef),
      { title: context.value.title, description: context.value.description },
    );
  });

export const disconnectStoreProduct = createServerFn({ method: "POST" })
  .validator(storeReasonInput)
  .handler(async ({ data }): Promise<StoreStateOutcome> => {
    const caller = await guard(StoreOperation.Disconnect);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    return runStoreDisconnect(
      depsOf(caller, runtime),
      { ...toRowRef(loaded.row), version: data.version },
      data.reason ?? null,
    );
  });

export const deleteStoreProduct = createServerFn({ method: "POST" })
  .validator(storeReasonInput)
  .handler(async ({ data }): Promise<StoreStateOutcome> => {
    const caller = await guard(StoreOperation.Delete);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    return runStoreDelete(
      depsOf(caller, runtime),
      { ...toRowRef(loaded.row), version: data.version },
      data.reason ?? null,
    );
  });

export const ackStoreImage = createServerFn({ method: "POST" })
  .validator(storeAckImageInput)
  .handler(async ({ data }): Promise<StoreStateOutcome> => {
    const caller = await guard(StoreOperation.AckImage);
    if (!caller) return denied;
    const runtime = await resolveStore(caller);
    if (isFailure(runtime)) return runtime;
    const loaded = await loadOwnedRow(caller, data.id, runtime.storeId);
    if (!loaded.ok) return loaded;
    let template: PodTemplate;
    try {
      template = await runtime.provider.getTemplate(loaded.row.template_id);
    } catch (error) {
      return mapStoreProviderError(error, false);
    }
    const images = await loadImageRows(caller, loaded.row.product_id);
    if (!images.ok) return images;
    const evaluation = evaluateStoreImage(
      images.value,
      data.imageVersionId,
      areasOf(template, loaded.variants),
    );
    return runStoreAckImage(
      { rpc: makeStoreRpc(caller) },
      { id: data.id, version: data.version },
      evaluation,
      { imageVersionId: data.imageVersionId, reason: data.reason },
    );
  });
