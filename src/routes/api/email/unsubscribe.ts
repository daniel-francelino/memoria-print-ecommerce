import { createFileRoute } from "@tanstack/react-router";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { buildNewsletterDeps } from "@/lib/site/shop/newsletter-deps.server";
import { handleOneClickUnsubscribe } from "@/lib/site/shop/newsletter-one-click";

const CLIENT_IP_HEADER = "cf-connecting-ip";
const UNKNOWN_CLIENT = "unknown";

const ipHashOf = async (request: Request) =>
  (await hashIp(request.headers.get(CLIENT_IP_HEADER)?.trim() || UNKNOWN_CLIENT)) ?? UNKNOWN_CLIENT;

const receive = ({ request }: { request: Request }) =>
  handleOneClickUnsubscribe(request, { deps: buildNewsletterDeps(), ipHashOf });

export const Route = createFileRoute("/api/email/unsubscribe")({
  server: {
    handlers: {
      GET: receive,
      POST: receive,
      PUT: receive,
      PATCH: receive,
      DELETE: receive,
    },
  },
});
