import { createFileRoute } from "@tanstack/react-router";
import { handleGoogleCallback } from "@/lib/site/shop/account/account-google.functions";

export const Route = createFileRoute("/(site)/account/google/callback")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => handleGoogleCallback(request),
    },
  },
});
