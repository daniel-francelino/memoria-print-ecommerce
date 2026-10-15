import { createFileRoute } from "@tanstack/react-router";

import { getPublishedSeoFiles } from "@/lib/site/public/public.functions";

/** The robots.txt of the published release; without one, the site is closed to crawlers. */
export const Route = createFileRoute("/(site)/robots.txt")({
  server: {
    handlers: {
      GET: async () => {
        const files = await getPublishedSeoFiles();
        return new Response(files.robots, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
