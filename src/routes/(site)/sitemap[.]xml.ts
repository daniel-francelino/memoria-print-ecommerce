import { createFileRoute } from "@tanstack/react-router";
import { getPublishedSeoFiles } from "@/lib/site/public/public.functions";

export const Route = createFileRoute("/(site)/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const files = await getPublishedSeoFiles();
        if (!files.sitemap) return new Response("Not found", { status: 404 });
        return new Response(files.sitemap, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
