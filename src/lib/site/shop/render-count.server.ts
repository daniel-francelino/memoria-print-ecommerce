import { classifyRender, type RenderEvent } from "@/lib/shared/analytics/render-classify";
import { RENDER_COUNTRY_HEADER } from "@/lib/shared/analytics/render-constants";
import { countSafely, type AnalyticsRpc } from "@/lib/shared/jobs/analytics-count";
import { runInBackground } from "@/lib/shared/jobs/background.server";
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

export const recordRender = (
  request: Request,
  response: Response,
  rpc: AnalyticsRpc = defaultRpc,
): void => {
  try {
    const contentType = response.headers.get(HeaderName.ContentType) ?? "";
    if (!contentType.toLowerCase().startsWith(HTML_CONTENT_TYPE)) return;
    const event = classifyRender({
      url: request.url,
      userAgent: request.headers.get(HeaderName.UserAgent),
      referer: request.headers.get(HeaderName.Referer),
      country: request.headers.get(HeaderName.Country),
      status: response.status,
    });
    if (!event) return;
    runInBackground(
      () => countSafely(rpc, ServiceRpc.ShopRenderCount, renderRpcArgs(event)),
      request,
    );
  } catch {
    return undefined;
  }
};
