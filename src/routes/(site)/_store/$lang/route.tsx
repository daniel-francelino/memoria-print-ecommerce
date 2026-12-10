import { createFileRoute, notFound } from "@tanstack/react-router";
import { isSupportedLanguage } from "@/lib/shared/language";

export const Route = createFileRoute("/(site)/_store/$lang")({
  beforeLoad: ({ params }) => {
    if (!isSupportedLanguage(params.lang)) throw notFound();
    return { language: params.lang };
  },
});
