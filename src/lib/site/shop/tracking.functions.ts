import { createServerFn } from "@tanstack/react-start";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { clientIp, isSameOrigin } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import {
  TRACKING_INVALID_MESSAGE,
  trackingRequestSchema,
  trackingVerifySchema,
  type TrackingRequestOutcome,
  type TrackingVerifyOutcome,
} from "@/lib/site/shop/tracking-types";
import { runTrackingRequest, runTrackingVerify, type TrackingDeps } from "@/lib/site/shop/tracking";

const buildDeps = (): TrackingDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  hmac: async (value) => (await hashIp(value)) ?? "",
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
});

const callerOf = async () => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  if (!ip) return null;
  const ipHash = await hashIp(ip);
  return ipHash ? { ipHash } : null;
};

export const requestTrackingCode = createServerFn({ method: "POST" })
  .validator(trackingRequestSchema)
  .handler(async ({ data }): Promise<TrackingRequestOutcome> => {
    const caller = await callerOf();
    if (!caller) return { ok: false, message: TRACKING_INVALID_MESSAGE };
    return runTrackingRequest(buildDeps(), caller, data);
  });

export const verifyTrackingCode = createServerFn({ method: "POST" })
  .validator(trackingVerifySchema)
  .handler(async ({ data }): Promise<TrackingVerifyOutcome> => {
    const caller = await callerOf();
    if (!caller) return { ok: false, message: TRACKING_INVALID_MESSAGE };
    return runTrackingVerify(buildDeps(), caller, data);
  });
