import {
  classifyRender,
  productSlugRefOf,
  type ProductSlugRef,
  type RenderEvent,
} from "@/lib/shared/analytics/render-classify";
import { ISO_COUNTRY_CODES } from "@/lib/shared/analytics/country-codes";
import { cityOfRequest, countryFromPlatform } from "@/lib/shared/analytics/render-city";
import { RENDER_COUNTRY_HEADER, RenderKind } from "@/lib/shared/analytics/render-constants";
import { countSafely, type AnalyticsRpc } from "@/lib/shared/jobs/analytics-count";
import { runInBackground } from "@/lib/shared/jobs/background.server";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { ServiceRpc, serviceRpc } from "@/lib/shared/supabase/service.server";

const defaultRpc: AnalyticsRpc = (name, args) => serviceRpc(name, args);

const COUNTED_METHOD = "GET";
const COUNTED_HANDLER = "router";
const HTML_CONTENT_TYPE = "text/html";
const EXCLUDED_PATH = /^\/(admin|api|s|o)(\/|$)/;
const HeaderName = {
  UserAgent: "user-agent",
  Referer: "referer",
  Country: RENDER_COUNTRY_HEADER,
  ContentType: "content-type",
} as const;

export const isCountableRequest = (
  handlerType: string,
  method: string,
  pathname: string,
): boolean =>
  handlerType === COUNTED_HANDLER && method === COUNTED_METHOD && !EXCLUDED_PATH.test(pathname);

export const renderRpcArgs = (event: RenderEvent): Record<string, unknown> => ({
  p_kind: event.kind,
  p_country: event.country,
  p_language: event.language,
  p_product: event.productId,
  p_collection_slug: event.collectionSlug,
  p_actor: event.actor,
  p_source: event.source,
  p_ref_host: event.refHost,
  p_utm_source: event.utmSource,
  p_utm_medium: event.utmMedium,
  p_rule_version: event.ruleVersion,
});

export const cityRpcArgs = (event: RenderEvent): Record<string, unknown> | null =>
  ISO_COUNTRY_CODES.has(event.country)
    ? {
        p_country: event.country,
        p_city: event.city,
        p_actor: event.actor,
        p_rule_version: event.ruleVersion,
      }
    : null;

export type ProductSlugResolver = (ref: ProductSlugRef) => Promise<string | null>;

const PRODUCT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const defaultResolveProduct: ProductSlugResolver = async ({ language, slug }) => {
  const { data, error } = await getSupabaseAnonClient().rpc("shop_product_ref", {
    p_locale: language,
    p_ref: slug,
  });
  if (error || typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const id = (data as Record<string, unknown>)["id"];
  return typeof id === "string" && PRODUCT_ID_PATTERN.test(id) ? id : null;
};

const withProductId = async (
  event: RenderEvent,
  url: string,
  resolve: ProductSlugResolver,
): Promise<RenderEvent> => {
  if (event.kind !== RenderKind.Product || event.productId !== null) return event;
  const ref = productSlugRefOf(url);
  if (!ref) return event;
  try {
    return { ...event, productId: await resolve(ref) };
  } catch {
    return event;
  }
};

const countRender = async (rpc: AnalyticsRpc, event: RenderEvent): Promise<void> => {
  await countSafely(rpc, ServiceRpc.ShopRenderCount, renderRpcArgs(event));
  const cityArgs = cityRpcArgs(event);
  if (cityArgs) await countSafely(rpc, ServiceRpc.ShopCityCount, cityArgs);
};

export const recordRender = (
  request: Request,
  response: Response,
  rpc: AnalyticsRpc = defaultRpc,
  resolveProduct: ProductSlugResolver = defaultResolveProduct,
): void => {
  try {
    const contentType = response.headers.get(HeaderName.ContentType) ?? "";
    if (!contentType.toLowerCase().startsWith(HTML_CONTENT_TYPE)) return;
    const event = classifyRender({
      url: request.url,
      userAgent: request.headers.get(HeaderName.UserAgent),
      referer: request.headers.get(HeaderName.Referer),
      country: request.headers.get(HeaderName.Country) ?? countryFromPlatform(request),
      city: cityOfRequest(request),
      status: response.status,
    });
    if (!event) return;
    runInBackground(
      async () => countRender(rpc, await withProductId(event, request.url, resolveProduct)),
      request,
    );
  } catch {
    return undefined;
  }
};
