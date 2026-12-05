import { createFileRoute } from "@tanstack/react-router";
import { handleGelatoWebhook } from "@/lib/erp/pod/webhook/handler";
import { resolveConfirmProvider } from "@/lib/erp/pod/webhook/confirm-provider.server";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";

const receive = ({ request }: { request: Request }) =>
  handleGelatoWebhook(request, {
    readEnv: readProcessEnv,
    rpc: (name, args) => serviceRpc(name, args),
    resolveProvider: () => resolveConfirmProvider(readProcessEnv),
  });

export const Route = createFileRoute("/api/webhooks/gelato")({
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
