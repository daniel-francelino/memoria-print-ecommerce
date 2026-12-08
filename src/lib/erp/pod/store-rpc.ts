import { z } from "zod";
import type { Caller } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { fail, type Failure } from "@/lib/shared/server-utils";
import { StoreRpcName, storeRpc } from "@/lib/erp/pod/store-db-untyped";

export const STORE_RPC_OUTPUT_MESSAGE = "Não foi possível ler a resposta do servidor.";

export type StoreStep<T> = { ok: true; value: T } | { ok: false; failure: Failure };

export type StoreMappingArg = {
  variantId: string;
  templateVariantId: string;
  expectedProductUid: string;
};

export type StoreRemoteVariantArg = {
  gelatoVariantId: string | null;
  productUid: string | null;
  connectionStatus: string;
};

export type StoreCreateVariantArg = StoreRemoteVariantArg & { templateVariantId: string };

export type StoreActionName = "publish" | "update" | "disconnect" | "delete";
export type StoreRemoteSource = "refresh" | "reconcile" | "action";

export type StoreRpcPort = {
  beginCreate(args: {
    productId: string;
    templateId: string;
    storeId: string;
    placeholder: string;
    imageVersionId: string;
    mapping: StoreMappingArg[];
  }): Promise<StoreStep<{ id: string; version: number; correlationTag: string }>>;
  recordCreate(args: {
    id: string;
    version: number;
    gelatoProductId: string;
    gelatoStatus: string;
    title: string;
    descriptionHash: string;
    variants: StoreCreateVariantArg[];
  }): Promise<StoreStep<{ ok: boolean; code: string | null; version: number }>>;
  markCreateFailed(args: {
    id: string;
    version: number;
    unknown: boolean;
    code: string | null;
    reason: string | null;
  }): Promise<StoreStep<{ state: string; version: number }>>;
  linkVariants(args: {
    id: string;
    version: number;
  }): Promise<StoreStep<{ linksSynced: boolean; version: number }>>;
  beginAction(args: {
    id: string;
    version: number;
    action: StoreActionName;
    reason: string | null;
  }): Promise<StoreStep<{ state: string; version: number; openOrders: number }>>;
  recordRemote(args: {
    id: string;
    version: number;
    gelatoStatus: string | null;
    errorCode: string | null;
    variants: StoreRemoteVariantArg[];
    source: StoreRemoteSource;
  }): Promise<StoreStep<{ state: string; version: number; code: string | null }>>;
  recordMissing(args: {
    id: string;
    version: number;
    observedStoreId: string;
    observedAt: string;
    source: StoreRemoteSource;
  }): Promise<StoreStep<{ state: string; version: number; code: string | null }>>;
  finishAction(args: {
    id: string;
    version: number;
    action: StoreActionName;
    outcome: "failed" | "unknown";
    code: string | null;
  }): Promise<StoreStep<{ state: string; version: number }>>;
  recordUpdate(args: {
    id: string;
    version: number;
    title: string;
    descriptionHash: string;
  }): Promise<StoreStep<{ state: string; version: number }>>;
  ackImage(args: {
    id: string;
    version: number;
    imageVersionId: string;
    reason: string;
  }): Promise<StoreStep<{ state: string; version: number }>>;
  finishDelete(args: { id: string; version: number }): Promise<StoreStep<{ version: number }>>;
};

const beginCreateOut = z.object({
  id: z.string().uuid(),
  version: z.number().int(),
  correlation_tag: z.string().min(1),
});
const recordCreateOut = z.object({
  ok: z.boolean(),
  code: z.string().nullish(),
  version: z.number().int(),
});
const stateOut = z.object({ state: z.string(), version: z.number().int() });
const remoteOut = z.object({
  state: z.string(),
  version: z.number().int(),
  code: z.string().nullish(),
});
const linkOut = z.object({ links_synced: z.boolean(), version: z.number().int() });
const beginActionOut = z.object({
  state: z.string(),
  version: z.number().int(),
  open_orders: z.number().int(),
});
const versionOut = z.object({ version: z.number().int() });

export const unreadableOutput = (): Failure => ({
  ok: false,
  code: "unavailable",
  message: STORE_RPC_OUTPUT_MESSAGE,
});

async function call<S extends z.ZodTypeAny>(
  caller: Pick<Caller, "supabase">,
  name: StoreRpcName,
  args: Record<string, unknown>,
  schema: S,
  fallback: string,
): Promise<StoreStep<z.infer<S>>> {
  const { data, error } = await storeRpc(caller.supabase, name, args);
  if (error) return { ok: false, failure: fail(error, fallback) };
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    logError("unexpected store rpc output", name, parsed.error.issues.slice(0, 3));
    return { ok: false, failure: unreadableOutput() };
  }
  return { ok: true, value: parsed.data };
}

const mapStep = <A, B>(step: StoreStep<A>, map: (value: A) => B): StoreStep<B> =>
  step.ok ? { ok: true, value: map(step.value) } : step;

const FALLBACK = "Não foi possível concluir a operação na loja Gelato.";

export function makeStoreRpc(caller: Pick<Caller, "supabase">): StoreRpcPort {
  return {
    async beginCreate(a) {
      const step = await call(
        caller,
        StoreRpcName.BeginCreate,
        {
          p_product: a.productId,
          p_template_id: a.templateId,
          p_store_id: a.storeId,
          p_placeholder: a.placeholder,
          p_image_version: a.imageVersionId,
          p_mapping: a.mapping,
        },
        beginCreateOut,
        FALLBACK,
      );
      return mapStep(step, (v) => ({
        id: v.id,
        version: v.version,
        correlationTag: v.correlation_tag,
      }));
    },
    async recordCreate(a) {
      const step = await call(
        caller,
        StoreRpcName.RecordCreate,
        {
          p_id: a.id,
          p_version: a.version,
          p_gelato_product_id: a.gelatoProductId,
          p_gelato_status: a.gelatoStatus,
          p_title: a.title,
          p_description_hash: a.descriptionHash,
          p_variants: a.variants,
        },
        recordCreateOut,
        FALLBACK,
      );
      return mapStep(step, (v) => ({ ok: v.ok, code: v.code ?? null, version: v.version }));
    },
    markCreateFailed(a) {
      return call(
        caller,
        StoreRpcName.MarkCreateFailed,
        {
          p_id: a.id,
          p_version: a.version,
          p_unknown: a.unknown,
          p_code: a.code,
          p_reason: a.reason,
        },
        stateOut,
        FALLBACK,
      );
    },
    async linkVariants(a) {
      const step = await call(
        caller,
        StoreRpcName.LinkVariants,
        { p_id: a.id, p_version: a.version },
        linkOut,
        FALLBACK,
      );
      return mapStep(step, (v) => ({ linksSynced: v.links_synced, version: v.version }));
    },
    async beginAction(a) {
      const step = await call(
        caller,
        StoreRpcName.BeginAction,
        { p_id: a.id, p_version: a.version, p_action: a.action, p_reason: a.reason },
        beginActionOut,
        FALLBACK,
      );
      return mapStep(step, (v) => ({
        state: v.state,
        version: v.version,
        openOrders: v.open_orders,
      }));
    },
    async recordRemote(a) {
      const step = await call(
        caller,
        StoreRpcName.RecordRemote,
        {
          p_id: a.id,
          p_version: a.version,
          p_gelato_status: a.gelatoStatus,
          p_error_code: a.errorCode,
          p_variants: a.variants,
          p_observed_at: null,
          p_source: a.source,
        },
        remoteOut,
        FALLBACK,
      );
      return mapStep(step, (v) => ({ state: v.state, version: v.version, code: v.code ?? null }));
    },
    async recordMissing(a) {
      const step = await call(
        caller,
        StoreRpcName.RecordMissing,
        {
          p_id: a.id,
          p_version: a.version,
          p_observed_store_id: a.observedStoreId,
          p_observed_at: a.observedAt,
          p_source: a.source,
        },
        remoteOut,
        FALLBACK,
      );
      return mapStep(step, (v) => ({ state: v.state, version: v.version, code: v.code ?? null }));
    },
    finishAction(a) {
      return call(
        caller,
        StoreRpcName.FinishAction,
        {
          p_id: a.id,
          p_version: a.version,
          p_action: a.action,
          p_outcome: a.outcome,
          p_code: a.code,
        },
        stateOut,
        FALLBACK,
      );
    },
    recordUpdate(a) {
      return call(
        caller,
        StoreRpcName.RecordUpdate,
        {
          p_id: a.id,
          p_version: a.version,
          p_title: a.title,
          p_description_hash: a.descriptionHash,
        },
        stateOut,
        FALLBACK,
      );
    },
    ackImage(a) {
      return call(
        caller,
        StoreRpcName.AckImage,
        {
          p_id: a.id,
          p_version: a.version,
          p_image_version: a.imageVersionId,
          p_reason: a.reason,
        },
        stateOut,
        FALLBACK,
      );
    },
    finishDelete(a) {
      return call(
        caller,
        StoreRpcName.FinishDelete,
        { p_id: a.id, p_version: a.version },
        versionOut,
        FALLBACK,
      );
    },
  };
}
