import { createFileRoute } from "@tanstack/react-router";
import { getSiteBase } from "@/lib/shared/site-url.server";
import { buildLlmsTxt } from "@/lib/shared/content/llms";

export const Route = createFileRoute("/(site)/llms.txt")({
  server: {
    handlers: {
      GET: () =>
        new Response(buildLlmsTxt(getSiteBase()), {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }),
    },
  },
});
