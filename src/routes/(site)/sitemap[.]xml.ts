import { createFileRoute } from "@tanstack/react-router";

import { getPublishedSeoFiles } from "@/lib/site/public/public.functions";

/** Pages of the release the site shows now; before the first publication, the two it always had. */
const STATIC_SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://memoriaprint.pt/</loc></url>
  <url><loc>https://memoriaprint.pt/catalog</loc></url>
</urlset>
`;

export const Route = createFileRoute("/(site)/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const files = await getPublishedSeoFiles();
        return new Response(files?.sitemap ?? STATIC_SITEMAP, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
