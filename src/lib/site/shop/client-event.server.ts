import { getRequestHeader } from "@tanstack/react-start/server";
import { RenderActor, RENDER_COUNTRY_HEADER } from "@/lib/shared/analytics/render-constants";
import { classifyActor, classifyCountry } from "@/lib/shared/analytics/render-classify";
import { CLIENT_EVENT_RULE_VERSION, ConsentStatus } from "@/lib/shared/consent/consent-constants";
import { readConsentFromCookieHeader } from "@/lib/shared/consent/consent-cookie";
import { countSafely, type AnalyticsRpc } from "@/lib/shared/jobs/analytics-count";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { ClientEventInput } from "@/lib/site/shop/client-event-schema";

export const CLIENT_EVENT_PER_MINUTE = 600;
export const CLIENT_EVENT_WINDOW = "1 minute";

const HeaderName = { Cookie: "cookie", UserAgent: "user-agent" } as const;

export type ClientEventContext = {
  cookieHeader: string | null;
  userAgent: string | null;
  country: string | null;
};

export type ClientEventDeps = {
  rpc: AnalyticsRpc;
  allow: (key: string, limit: number, window: string) => Promise<boolean>;
  defer: (task: () => Promise<unknown>) => void;
};

export const readClientEventContext = (): ClientEventContext => ({
  cookieHeader: getRequestHeader(HeaderName.Cookie) ?? null,
  userAgent: getRequestHeader(HeaderName.UserAgent) ?? null,
  country: getRequestHeader(RENDER_COUNTRY_HEADER) ?? null,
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
  readConsentFromCookieHeader(context.cookieHeader) === ConsentStatus.Granted &&
  classifyActor(context.userAgent) === RenderActor.LikelyHuman;

export const handleClientEvent = (
  input: ClientEventInput,
  context: ClientEventContext,
  deps: ClientEventDeps,
): boolean => {
  if (!shouldRecordClientEvent(context)) return false;
  const args = clientEventRpcArgs(input, context.country);
  deps.defer(async () => {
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
