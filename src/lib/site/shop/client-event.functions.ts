import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { runInBackground } from "@/lib/shared/jobs/background.server";
import { denied, type Result } from "@/lib/shared/server-utils";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { isSameOrigin } from "@/lib/site/shop/cart-cookie";
import { clientEventSchema } from "@/lib/site/shop/client-event-schema";
import { loadClientAnalyticsFlag } from "@/lib/site/shop/client-analytics-flag.server";
import {
  clientEventBucket,
  handleClientEvent,
  readClientEventContext,
} from "@/lib/site/shop/client-event.server";
import { allowed } from "@/lib/site/shop/rate-limit";

const requestOrNull = (): Request | null => {
  try {
    return getRequest();
  } catch {
    return null;
  }
};

export const recordClientEvent = createServerFn({ method: "POST" })
  .validator(clientEventSchema)
  .handler(async ({ data }): Promise<Result> => {
    if (!isSameOrigin()) return denied;
    try {
      const host = requestOrNull();
      handleClientEvent(data, readClientEventContext(), {
        enabled: loadClientAnalyticsFlag,
        admit: clientEventBucket.take,
        rpc: (name, args) => serviceRpc(name, args),
        allow: allowed,
        defer: (task) => runInBackground(task, host),
      });
    } catch {
      return { ok: true };
    }
    return { ok: true };
  });
