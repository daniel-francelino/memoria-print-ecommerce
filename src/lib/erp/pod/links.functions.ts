import { createServerFn } from "@tanstack/react-start";
import type { Json } from "@/lib/shared/supabase/database.types";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, notFound, type Result } from "@/lib/shared/server-utils";
import { requireAllActions } from "./guards";
import {
  evaluateVariantReadiness,
  type PodCountryReadiness,
  type ReadinessSnapshot,
} from "./readiness";
import {
  podDestinationInput,
  podLinkStatusInput,
  podLinkVariantInput,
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

export const linkVariantToPod = createServerFn({ method: "POST" })
  .validator(podLinkVariantInput)
  .handler(async ({ data }): Promise<Result<{ linkId: string }>> => {
    const caller = await requireActionServer(Action.Pod.Link);
    if (!caller) return denied;

    const { data: linkId, error } = await caller.supabase.rpc("pod_link_variant", {
      p_variant: data.variantId,
      p_provider: data.provider,
      p_product_uid: data.productUid,
      p_spec: data.spec as Json,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível vincular a variação.");
    return { ok: true, linkId };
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
