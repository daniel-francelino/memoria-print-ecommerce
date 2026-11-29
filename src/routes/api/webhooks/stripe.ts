import { createFileRoute } from "@tanstack/react-router";
import { handleStripeWebhook } from "@/lib/erp/payments/gateway/webhook/handler";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";

const receive = ({ request }: { request: Request }) =>
  handleStripeWebhook(request, {
    readEnv: readProcessEnv,
    rpc: (name, args) => serviceRpc(name, args),
    now: () => new Date(),
    createGateway: (secretKey) => createStripeGateway({ secretKey, keepOtherLivemode: true }),
  });

export const Route = createFileRoute("/api/webhooks/stripe")({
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
