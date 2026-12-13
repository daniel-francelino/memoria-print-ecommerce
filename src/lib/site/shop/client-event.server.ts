import { getRequestHeader } from "@tanstack/react-start/server";
import { RenderActor, RENDER_COUNTRY_HEADER } from "@/lib/shared/analytics/render-constants";
import { classifyActor, classifyCountry } from "@/lib/shared/analytics/render-classify";
import { CLIENT_EVENT_RULE_VERSION, ConsentStatus } from "@/lib/shared/consent/consent-constants";
import { readConsentFromCookieHeader } from "@/lib/shared/consent/consent-cookie";
import { countSafely, type AnalyticsRpc } from "@/lib/shared/jobs/analytics-count";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { ClientEventInput } from "@/lib/site/shop/client-event-schema";
import { createTokenBucket } from "@/lib/site/shop/token-bucket";

export const CLIENT_EVENT_PER_MINUTE = 600;
export const CLIENT_EVENT_WINDOW = "1 minute";

export const CLIENT_EVENT_BUCKET_CAPACITY = 100;
export const CLIENT_EVENT_BUCKET_REFILL_PER_SECOND = 10;
const GPC_ON = "1";

const HeaderName = { Cookie: "cookie", UserAgent: "user-agent", Gpc: "sec-gpc" } as const;

export const clientEventBucket = createTokenBucket(
  CLIENT_EVENT_BUCKET_CAPACITY,
  CLIENT_EVENT_BUCKET_REFILL_PER_SECOND,
);

export type ClientEventContext = {
  cookieHeader: string | null;
  userAgent: string | null;
  country: string | null;
  gpc: string | null;
};

export type ClientEventDeps = {
  enabled: () => Promise<boolean>;
  admit: () => boolean;
  rpc: AnalyticsRpc;
  allow: (key: string, limit: number, window: string) => Promise<boolean>;
  defer: (task: () => Promise<unknown>) => void;
};

export const readClientEventContext = (): ClientEventContext => ({
  cookieHeader: getRequestHeader(HeaderName.Cookie) ?? null,
  userAgent: getRequestHeader(HeaderName.UserAgent) ?? null,
  country: getRequestHeader(RENDER_COUNTRY_HEADER) ?? null,
  gpc: getRequestHeader(HeaderName.Gpc) ?? null,
});

export const clientEventRpcArgs = (
  input: ClientEventInput,
  country: string | null,
): Record<string, unknown> => ({
  p_event: input.event,
  p_origin: input.origin ?? null,
  p_id: input.id ?? null,
  p_country: classifyCountry(country),
  p_language: input.language,
  p_rule_version: CLIENT_EVENT_RULE_VERSION,
});

export const shouldRecordClientEvent = (context: ClientEventContext): boolean =>
  context.gpc?.trim() !== GPC_ON &&
  readConsentFromCookieHeader(context.cookieHeader) === ConsentStatus.Granted &&
  classifyActor(context.userAgent) === RenderActor.LikelyHuman;

export const handleClientEvent = (
  input: ClientEventInput,
  context: ClientEventContext,
  deps: ClientEventDeps,
): boolean => {
  if (!shouldRecordClientEvent(context)) return false;
  if (!deps.admit()) return false;
  const args = clientEventRpcArgs(input, context.country);
  deps.defer(async () => {
    if (!(await deps.enabled())) return;
    if (
      !(await deps.allow(
        `client:event:${input.event}`,
        CLIENT_EVENT_PER_MINUTE,
        CLIENT_EVENT_WINDOW,
      ))
    )
      return;
    await countSafely(deps.rpc, ServiceRpc.ShopClientEventCount, args);
  });
  return true;
};
