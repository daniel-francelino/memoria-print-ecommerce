import { createServerFn } from "@tanstack/react-start";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import {
  clearVisitorId,
  clientIp,
  isSameOrigin,
  newCartToken,
  readVisitorId,
  writeVisitorId,
} from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import {
  CONSENT_GIVEN_MESSAGE,
  WAITLIST_INVALID_MESSAGE,
  WAITLIST_TOKEN_INVALID_MESSAGE,
  funnelEventSchema,
  waitlistJoinSchema,
  waitlistTokenSchema,
  type FunnelOutcome,
  type WaitlistOutcome,
  type WaitlistTokenOutcome,
} from "@/lib/site/shop/waitlist-types";
import {
  runFunnelRecord,
  runGiveConsent,
  runWaitlistConfirm,
  runWaitlistForget,
  runWaitlistJoin,
  type WaitlistDeps,
} from "@/lib/site/shop/waitlist";

const buildDeps = (): WaitlistDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  hmac: async (value) => (await hashIp(value)) ?? "",
  newToken: newCartToken,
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

export const joinWaitlist = createServerFn({ method: "POST" })
  .validator(waitlistJoinSchema)
  .handler(async ({ data }): Promise<WaitlistOutcome> => {
    const caller = await callerOf();
    if (!caller) return { ok: false, message: WAITLIST_INVALID_MESSAGE };
    return runWaitlistJoin(buildDeps(), caller, data);
  });

export const confirmWaitlist = createServerFn({ method: "POST" })
  .validator(waitlistTokenSchema)
  .handler(async ({ data }): Promise<WaitlistTokenOutcome> => {
    const caller = await callerOf();
    if (!caller) return { ok: false, message: WAITLIST_TOKEN_INVALID_MESSAGE };
    return runWaitlistConfirm(buildDeps(), caller, data.token);
  });

export const forgetWaitlist = createServerFn({ method: "POST" })
  .validator(waitlistTokenSchema)
  .handler(async ({ data }): Promise<WaitlistTokenOutcome> => {
    const caller = await callerOf();
    if (!caller) return { ok: false, message: WAITLIST_TOKEN_INVALID_MESSAGE };
    return runWaitlistForget(buildDeps(), caller, data.token);
  });

export const giveConsent = createServerFn({ method: "POST" }).handler(
  async (): Promise<WaitlistTokenOutcome> => {
    const caller = await callerOf();
    if (!caller) return { ok: false, message: WAITLIST_INVALID_MESSAGE };
    return runGiveConsent(buildDeps(), caller, writeVisitorId);
  },
);

export const withdrawConsent = createServerFn({ method: "POST" }).handler(
  async (): Promise<WaitlistTokenOutcome> => {
    if (!isSameOrigin()) return { ok: false, message: WAITLIST_INVALID_MESSAGE };
    clearVisitorId();
    return { ok: true, message: CONSENT_GIVEN_MESSAGE };
  },
);

export const recordFunnelEvent = createServerFn({ method: "POST" })
  .validator(funnelEventSchema)
  .handler(async ({ data }): Promise<FunnelOutcome> => {
    const caller = await callerOf();
    if (!caller) return { ok: false };
    return runFunnelRecord(buildDeps(), caller, readVisitorId(), data);
  });
