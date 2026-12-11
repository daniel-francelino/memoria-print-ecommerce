import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL } from "@/lib/shared/contact";
import { buildLlmsTxt } from "@/lib/shared/content/llms";

export const Route = createFileRoute("/(site)/llms.txt")({
  server: {
    handlers: {
      GET: () =>
        new Response(buildLlmsTxt(SITE_URL), {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }),
    },
  },
});
