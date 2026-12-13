import { normalizeOrderCode } from "@/lib/site/shop/order-code";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  TRACKING_INVALID_MESSAGE,
  TRACKING_REQUEST_MESSAGE,
  TRACKING_TOO_MANY_MESSAGE,
  TrackingStatus,
  trackingVerifyAnswerSchema,
  type TrackingRequest,
  type TrackingRequestOutcome,
  type TrackingVerify,
  type TrackingVerifyOutcome,
} from "@/lib/site/shop/tracking-types";

export const TRACKING_MIN_MS = 400;
const MINUTE = "1 minute";
const QUARTER_HOUR = "15 minutes";
const REQUEST_PER_IP = 5;
const REQUEST_PER_ORDER = 3;
const VERIFY_PER_IP = 10;
const VERIFY_PER_ORDER = 10;

export type TrackingDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  hmac: (value: string) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

export type TrackingCaller = { ipHash: string };

const normalize = (value: string) => value.trim().toLowerCase();

const withFloor = async <T>(deps: TrackingDeps, work: () => Promise<T>): Promise<T> => {
  const started = deps.now();
  const result = await work();
  const rest = TRACKING_MIN_MS - (deps.now() - started);
  if (rest > 0) await deps.sleep(rest);
  return result;
};

const withinLimits = async (
  deps: TrackingDeps,
  scope: string,
  caller: TrackingCaller,
  input: { order: string; email: string },
  perIp: number,
  perOrder: number,
) => {
  const orderKey = await deps.hmac(
    `${normalizeOrderCode(input.order) ?? normalize(input.order)}:${normalize(input.email)}`,
  );
  if (!(await deps.allowed(`${scope}:ip:${caller.ipHash}`, perIp, MINUTE))) return false;
  return deps.allowed(`${scope}:ord:${orderKey}`, perOrder, QUARTER_HOUR);
};

export const runTrackingRequest = (
  deps: TrackingDeps,
  caller: TrackingCaller,
  input: TrackingRequest,
): Promise<TrackingRequestOutcome> =>
  withFloor(deps, async () => {
    const within = await withinLimits(
      deps,
      "track-req",
      caller,
      input,
      REQUEST_PER_IP,
      REQUEST_PER_ORDER,
    );
    if (!within) return { ok: false, message: TRACKING_TOO_MANY_MESSAGE };
    try {
      await deps.rpc(ServiceRpc.ShopTrackingRequest, {
        p_order_ref: input.order,
        p_email: input.email,
      });
    } catch {
      return { ok: true, message: TRACKING_REQUEST_MESSAGE };
    }
    return { ok: true, message: TRACKING_REQUEST_MESSAGE };
  });

export const runTrackingVerify = (
  deps: TrackingDeps,
  caller: TrackingCaller,
  input: TrackingVerify,
): Promise<TrackingVerifyOutcome> =>
  withFloor(deps, async () => {
    const within = await withinLimits(
      deps,
      "track-ver",
      caller,
      input,
      VERIFY_PER_IP,
      VERIFY_PER_ORDER,
    );
    if (!within) return { ok: false, message: TRACKING_TOO_MANY_MESSAGE };
    try {
      const raw = await deps.rpc(ServiceRpc.ShopTrackingVerify, {
        p_order_ref: input.order,
        p_email: input.email,
        p_code: input.code,
      });
      const parsed = trackingVerifyAnswerSchema.safeParse(raw);
      if (parsed.success && parsed.data.status === TrackingStatus.Ok) {
        return { ok: true, order: parsed.data.order };
      }
    } catch {
      return { ok: false, message: TRACKING_INVALID_MESSAGE };
    }
    return { ok: false, message: TRACKING_INVALID_MESSAGE };
  });
