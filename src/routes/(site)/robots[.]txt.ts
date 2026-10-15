import { createFileRoute } from "@tanstack/react-router";

import { getPublishedSeoFiles } from "@/lib/site/public/public.functions";

/** Before the first publication: everything open except the backoffice and the private links. */
const STATIC_ROBOTS = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /s/
Disallow: /o/

Sitemap: https://memoriaprint.pt/sitemap.xml
`;

export const Route = createFileRoute("/(site)/robots.txt")({
  server: {
    handlers: {
      GET: async () => {
        const files = await getPublishedSeoFiles();
        return new Response(files?.robots ?? STATIC_ROBOTS, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
