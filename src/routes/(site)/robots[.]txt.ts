import { createFileRoute } from "@tanstack/react-router";
import { getPublishedRobots } from "@/lib/site/public/public.functions";

const RETRY_AFTER_SECONDS = "300";

export const Route = createFileRoute("/(site)/robots.txt")({
  server: {
    handlers: {
      GET: async () => {
        const file = await getPublishedRobots();
        if (file.kind !== "ok") {
          return new Response("Unavailable", {
            status: 503,
            headers: { "Retry-After": RETRY_AFTER_SECONDS },
          });
        }
        return new Response(file.body, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
