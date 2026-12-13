import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/lib/shared/supabase/database.types";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, notFound, parseOutput, type Result } from "@/lib/shared/server-utils";
import { requireAllActions } from "./guards";
import {
  POD_PROVIDER_LOAD_FAILED_MESSAGE,
  PodInspectKind,
  inspectFailure,
  inspectPodProduct as inspectProduct,
  prepareLinkSpec,
  stripSnapshot,
  type PodProductView,
} from "./product-inspect";
import { PodResolutionError } from "./quote-refresh";
import { checkProductAvailability, type PodAvailabilityView } from "./product-availability";
import { runGroupLink, type GroupLinkSummary, type GroupLinkVariant } from "./group-link";
import { mapVariantOptions, type VariantOptionInput } from "./option-mapping";
import {
  POD_OPTIONS_LOAD_FAILED_MESSAGE,
  mappingIssue,
  podSuggestMessages,
  suggestProducts,
  type PodSuggestion,
} from "./product-suggest";
import type { PodProvider } from "@/lib/shared/pod/provider";
import {
  evaluateVariantReadiness,
  type PodCountryReadiness,
  type ReadinessSnapshot,
} from "./readiness";
import {
  podDestinationInput,
  podInspectProductInput,
  podLinkStatusInput,
  podGroupLinkInput,
  podLinkVariantInput,
  podSuggestProductInput,
  podVariantRefInput,
} from "./schemas";
import {
  PodLinkStatus,
  type PodDestinationStatus,
  type PodEnvironment,
  type PodLinkView,
  type PodProviderView,
} from "./types";

export const listPodProviders = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ providers: PodProviderView[] }>> => {
    const caller = await requireActionServer(Action.Pod.View);
    if (!caller) return denied;

    const { data, error } = await caller.supabase
      .from("pod_providers")
      .select("code, name, active, environment")
      .order("code");
    if (error) return fail(error, "Não foi possível carregar os fornecedores de impressão.");
    return {
      ok: true,
      providers: (data ?? []).map((row) => ({
        code: row.code,
        name: row.name,
        active: row.active,
        environment: row.environment as PodEnvironment,
      })),
    };
  },
);

export const getVariantPodLink = createServerFn({ method: "GET" })
  .validator(podVariantRefInput)
  .handler(async ({ data }): Promise<Result<{ link: PodLinkView | null }>> => {
    const caller = await requireActionServer(Action.Pod.View);
    if (!caller) return denied;

    const { data: links, error } = await caller.supabase
      .from("pod_variant_links")
      .select("id, variant_id, provider, product_uid, spec, status, verified_at, version")
      .eq("variant_id", data.variantId)
      .order("updated_at", { ascending: false })
      .limit(20);
    if (error) return fail(error, "Não foi possível carregar o vínculo.");
    const row = links?.find((item) => item.status !== PodLinkStatus.Retired) ?? links?.[0];
    if (!row) return { ok: true, link: null };

    const { data: destinations, error: destinationsError } = await caller.supabase
      .from("pod_variant_destinations")
      .select("country_code, status, fulfillment_country, evidence, verified_at, version")
      .eq("link_id", row.id)
      .order("country_code");
    if (destinationsError) return fail(destinationsError, "Não foi possível carregar os destinos.");

    return {
      ok: true,
      link: {
        id: row.id,
        variantId: row.variant_id,
        provider: row.provider,
        productUid: row.product_uid,
        spec: row.spec,
        status: row.status as PodLinkStatus,
        verifiedAt: row.verified_at,
        version: row.version,
        destinations: (destinations ?? []).map((item) => ({
          country: item.country_code,
          status: item.status as PodDestinationStatus,
          fulfillmentCountry: item.fulfillment_country,
          evidence: item.evidence,
          verifiedAt: item.verified_at,
          version: item.version,
        })),
      },
    };
  });

type PodCaller = NonNullable<Awaited<ReturnType<typeof requireActionServer>>>;

async function loadPodProvider(
  caller: PodCaller,
  code: string,
): Promise<PodProvider | null | undefined> {
  const { data: row, error } = await caller.supabase
    .from("pod_providers")
    .select("active")
    .eq("code", code)
    .maybeSingle();
  if (error) return undefined;
  try {
    const { podProviderFor } = await import("./provider-factory.server");
    return podProviderFor(code, row);
  } catch (failure) {
    if (failure instanceof PodResolutionError) return null;
    logError("pod provider resolution failed", failure instanceof Error ? failure.name : "unknown");
    return null;
  }
}

export const inspectPodProduct = createServerFn({ method: "POST" })
  .validator(podInspectProductInput)
  .handler(async ({ data }): Promise<Result<{ product: PodProductView }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const provider = await loadPodProvider(caller, data.provider);
    if (provider === undefined) {
      return {
        ok: false,
        code: "unavailable",
        message: POD_PROVIDER_LOAD_FAILED_MESSAGE,
      };
    }
    if (provider === null) {
      const failure = inspectFailure(PodInspectKind.NotConfigured);
      return { ok: false, code: "invalid", message: failure.message };
    }
    const result = await inspectProduct(provider, data.productUid);
    if (result.ok) return { ok: true, product: result.product };
    return {
      ok: false,
      code: result.kind === PodInspectKind.NotFound ? "not_found" : "unavailable",
      message: result.message,
    };
  });

async function loadVariantOptions(
  caller: PodCaller,
  variantId: string,
): Promise<VariantOptionInput[] | null> {
  const { data, error } = await caller.supabase
    .from("product_variant_options")
    .select("product_attributes(name), product_attribute_options(name)")
    .eq("variant_id", variantId);
  if (error) return null;
  return (data ?? []).flatMap((row) => {
    const attribute = row.product_attributes?.name;
    const option = row.product_attribute_options?.name;
    return attribute && option ? [{ attribute, option }] : [];
  });
}

export type PodVariantHints = {
  sizeMm: { widthMm: number; heightMm: number } | null;
  issue: string | null;
};

export const getPodVariantHints = createServerFn({ method: "GET" })
  .validator(podVariantRefInput)
  .handler(async ({ data }): Promise<Result<{ hints: PodVariantHints }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const options = await loadVariantOptions(caller, data.variantId);
    if (options === null) {
      return { ok: false, code: "unavailable", message: POD_OPTIONS_LOAD_FAILED_MESSAGE };
    }
    const mapping = mapVariantOptions(options);
    return {
      ok: true,
      hints: mapping.ok
        ? { sizeMm: mapping.size, issue: null }
        : { sizeMm: null, issue: podSuggestMessages[mappingIssue(mapping)] },
    };
  });

export const suggestPodProducts = createServerFn({ method: "POST" })
  .validator(podSuggestProductInput)
  .handler(async ({ data }): Promise<Result<{ suggestion: PodSuggestion }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const provider = await loadPodProvider(caller, data.provider);
    if (provider === undefined) {
      return { ok: false, code: "unavailable", message: POD_PROVIDER_LOAD_FAILED_MESSAGE };
    }
    if (provider === null) {
      const failure = inspectFailure(PodInspectKind.NotConfigured);
      return { ok: false, code: "invalid", message: failure.message };
    }
    const options = await loadVariantOptions(caller, data.variantId);
    if (options === null) {
      return { ok: false, code: "unavailable", message: POD_OPTIONS_LOAD_FAILED_MESSAGE };
    }
    const result = await suggestProducts(provider, options);
    if (result.ok) return { ok: true, suggestion: result.suggestion };
    return { ok: false, code: result.notFound ? "not_found" : "invalid", message: result.message };
  });

export const getVariantPodAvailability = createServerFn({ method: "GET" })
  .validator(podVariantRefInput)
  .handler(async ({ data }): Promise<Result<{ availability: PodAvailabilityView }>> => {
    const caller = await requireActionServer(Action.Pod.View);
    if (!caller) return denied;

    const { data: links, error } = await caller.supabase
      .from("pod_variant_links")
      .select("provider, product_uid, spec")
      .eq("variant_id", data.variantId)
      .neq("status", PodLinkStatus.Retired)
      .limit(1);
    if (error) return fail(error, "Não foi possível carregar o vínculo.");
    const link = links?.[0] ?? null;
    const provider = link ? await loadPodProvider(caller, link.provider) : null;
    const availability = await checkProductAvailability({
      provider: provider ?? null,
      link: link ? { productUid: link.product_uid, spec: link.spec } : null,
    });
    return { ok: true, availability };
  });

const rawGroupVariantsSchema = z.array(
  z.object({
    id: z.string(),
    sku: z.string(),
    supply: z.string(),
    product_variant_options: z.array(
      z.object({
        product_attributes: z.object({ name: z.string() }).nullable(),
        product_attribute_options: z.object({ name: z.string() }).nullable(),
      }),
    ),
  }),
);

export const groupLinkProductVariants = createServerFn({ method: "POST" })
  .validator(podGroupLinkInput)
  .handler(async ({ data }): Promise<Result<{ summary: GroupLinkSummary }>> => {
    const caller = await requireAllActions([Action.Pod.Link, Action.Pod.View]);
    if (!caller) return denied;

    const provider = await loadPodProvider(caller, data.provider);
    if (provider === undefined) {
      return { ok: false, code: "unavailable", message: POD_PROVIDER_LOAD_FAILED_MESSAGE };
    }
    if (provider === null) {
      const failure = inspectFailure(PodInspectKind.NotConfigured);
      return { ok: false, code: "invalid", message: failure.message };
    }

    const { data: rows, error } = await caller.supabase
      .from("product_variants")
      .select(
        "id, sku, supply, product_variant_options(product_attributes(name), product_attribute_options(name))",
      )
      .eq("product_id", data.productId)
      .eq("status", "active")
      .order("sku");
    if (error) return fail(error, "Não foi possível carregar as variações.");
    const parsedRows = parseOutput(
      rawGroupVariantsSchema,
      rows ?? [],
      "Não foi possível carregar as variações.",
    );
    if (!parsedRows.ok) return parsedRows;
    const variantRows = parsedRows.value;
    const ids = variantRows.map((row) => row.id);
    const { data: existing, error: existingError } = await caller.supabase
      .from("pod_variant_links")
      .select("variant_id")
      .in("variant_id", ids);
    if (existingError) return fail(existingError, "Não foi possível carregar os vínculos.");
    const linked = new Set((existing ?? []).map((item) => item.variant_id));

    const variants: GroupLinkVariant[] = variantRows.map((row) => ({
      variantId: row.id,
      sku: row.sku,
      supply: row.supply,
      hasLink: linked.has(row.id),
      options: row.product_variant_options.flatMap((item) => {
        const attribute = item.product_attributes?.name;
        const option = item.product_attribute_options?.name;
        return attribute && option ? [{ attribute, option }] : [];
      }),
    }));

    const summary = await runGroupLink({
      provider,
      variants,
      save: async (input) => {
        const { error: rpcError } = await caller.supabase.rpc("pod_link_variant", {
          p_variant: input.variantId,
          p_provider: data.provider,
          p_product_uid: input.productUid,
          p_spec: input.spec as Json,
          p_version: null,
        });
        return rpcError ? fail(rpcError, "Não foi possível vincular a variação.").message : null;
      },
    });
    return { ok: true, summary };
  });

export const linkVariantToPod = createServerFn({ method: "POST" })
  .validator(podLinkVariantInput)
  .handler(async ({ data }): Promise<Result<{ linkId: string; warning: string | null }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const provider = await loadPodProvider(caller, data.provider);
    if (provider === undefined) {
      return {
        ok: false,
        code: "unavailable",
        message: POD_PROVIDER_LOAD_FAILED_MESSAGE,
      };
    }
    const { data: existing, error: existingError } = await caller.supabase
      .from("pod_variant_links")
      .select("product_uid, spec")
      .eq("variant_id", data.variantId)
      .eq("provider", data.provider)
      .maybeSingle();
    if (existingError) return fail(existingError, "Não foi possível carregar o vínculo.");

    const prepared = await prepareLinkSpec({
      provider,
      productUid: data.productUid,
      spec: stripSnapshot(data.spec),
      existing: existing ? { productUid: existing.product_uid, spec: existing.spec } : null,
    });
    if (!prepared.ok) {
      return {
        ok: false,
        code: prepared.kind === PodInspectKind.NotFound ? "not_found" : "unavailable",
        message: prepared.message,
      };
    }

    const { data: linkId, error } = await caller.supabase.rpc("pod_link_variant", {
      p_variant: data.variantId,
      p_provider: data.provider,
      p_product_uid: data.productUid,
      p_spec: prepared.spec as Json,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível vincular a variação.");
    return { ok: true, linkId, warning: prepared.warning };
  });

export const setPodLinkStatus = createServerFn({ method: "POST" })
  .validator(podLinkStatusInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("pod_set_link_status", {
      p_link: data.linkId,
      p_status: data.status,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível mudar o estado do vínculo.");
    return { ok: true };
  });

export const setPodDestination = createServerFn({ method: "POST" })
  .validator(podDestinationInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("pod_set_destination", {
      p_link: data.linkId,
      p_country: data.country,
      p_status: data.status,
      p_fulfillment_country: data.fulfillmentCountry,
      p_evidence: data.evidence,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o destino.");
    return { ok: true };
  });

export const getVariantPodReadiness = createServerFn({ method: "GET" })
  .validator(podVariantRefInput)
  .handler(
    async ({ data }): Promise<Result<{ variantId: string; countries: PodCountryReadiness[] }>> => {
      const caller = await requireAllActions([
        Action.Pod.View,
        Action.Costs.View,
        Action.Markets.View,
      ]);
      if (!caller) return denied;

      const { data: variant, error: variantError } = await caller.supabase
        .from("product_variants")
        .select("supply")
        .eq("id", data.variantId)
        .maybeSingle();
      if (variantError) return fail(variantError, "Não foi possível carregar a variação.");
      if (!variant) return notFound("Variação não encontrada.");

      const { data: links, error: linkError } = await caller.supabase
        .from("pod_variant_links")
        .select("id, provider, status")
        .eq("variant_id", data.variantId)
        .neq("status", PodLinkStatus.Retired)
        .limit(1);
      if (linkError) return fail(linkError, "Não foi possível carregar o vínculo.");
      const link = links?.[0] ?? null;

      const [providers, destinations, quotes, markets] = await Promise.all([
        link
          ? caller.supabase
              .from("pod_providers")
              .select("active, environment")
              .eq("code", link.provider)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        link
          ? caller.supabase
              .from("pod_variant_destinations")
              .select("country_code, status")
              .eq("link_id", link.id)
          : Promise.resolve({ data: [], error: null }),
        caller.supabase
          .from("pod_cost_quotes_current")
          .select("country_code, currency, product_cents, shipping_cents, valid_until")
          .eq("variant_id", data.variantId),
        caller.supabase.from("markets").select("country_code, state, currency"),
      ]);
      const failure = providers.error ?? destinations.error ?? quotes.error ?? markets.error;
      if (failure) return fail(failure, "Não foi possível avaliar a prontidão da variação.");

      const snapshot: ReadinessSnapshot = {
        supply: variant.supply,
        link: link ? { status: link.status, provider: link.provider } : null,
        provider: providers.data
          ? { active: providers.data.active, environment: providers.data.environment }
          : null,
        destinations: (destinations.data ?? []).map((item) => ({
          country: item.country_code,
          status: item.status,
        })),
        quotes: (quotes.data ?? []).map((item) => ({
          country: item.country_code ?? "",
          currency: item.currency ?? "",
          productCents: item.product_cents,
          shippingCents: item.shipping_cents,
          validUntil: item.valid_until,
        })),
        markets: (markets.data ?? []).map((item) => ({
          country: item.country_code,
          state: item.state,
          currency: item.currency,
        })),
      };
      return {
        ok: true,
        variantId: data.variantId,
        countries: evaluateVariantReadiness(snapshot, new Date()),
      };
    },
  );
