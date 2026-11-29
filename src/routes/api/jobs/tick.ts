import { createFileRoute } from "@tanstack/react-router";
import { createGatewayHandlers } from "@/lib/erp/payments/gateway/jobs/handlers";
import { RUNNER_DEFAULTS, runJobs } from "@/lib/shared/jobs/runner";
import { handleJobsTick } from "@/lib/shared/jobs/tick";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";

const WORKER_PREFIX = "tick";

const receive = ({ request }: { request: Request }) =>
  handleJobsTick(request, {
    readEnv: readProcessEnv,
    run: ({ maxJobs, budgetMs }) =>
      runJobs({
        rpc: (name, args) => serviceRpc(name, args),
        handlers: createGatewayHandlers(readProcessEnv, (secretKey) =>
          createStripeGateway({ secretKey, keepOtherLivemode: true }),
        ),
        now: () => Date.now(),
        config: {
          workerId: `${WORKER_PREFIX}:${crypto.randomUUID()}`,
          maxJobs,
          budgetMs,
          handlerTimeoutMs: RUNNER_DEFAULTS.handlerTimeoutMs,
          leaseSeconds: RUNNER_DEFAULTS.leaseSeconds,
        },
      }),
  });

export const Route = createFileRoute("/api/jobs/tick")({
  server: {
    handlers: {
      POST: receive,
      GET: receive,
      PUT: receive,
      PATCH: receive,
      DELETE: receive,
      HEAD: receive,
      OPTIONS: receive,
    },
  },
});
