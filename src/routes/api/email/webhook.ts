import { createFileRoute } from "@tanstack/react-router";
import { handleEmailWebhook } from "@/lib/shared/jobs/email-webhook";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";

const receive = ({ request }: { request: Request }) =>
  handleEmailWebhook(request, {
    readEnv: readProcessEnv,
    rpc: (name, args) => serviceRpc(name, args),
  });

export const Route = createFileRoute("/api/email/webhook")({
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
