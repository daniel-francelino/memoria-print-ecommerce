import { createFileRoute } from "@tanstack/react-router";
import { getPublishedSitemap } from "@/lib/site/public/public.functions";

const RETRY_AFTER_SECONDS = "300";

export const Route = createFileRoute("/(site)/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const file = await getPublishedSitemap();
        if (file.kind === "error") {
          return new Response("Unavailable", {
            status: 503,
            headers: { "Retry-After": RETRY_AFTER_SECONDS },
          });
        }
        if (file.kind === "none") return new Response("Not found", { status: 404 });
        return new Response(file.body, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
