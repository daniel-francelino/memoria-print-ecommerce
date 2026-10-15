import { createFileRoute } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { useEffect, useState } from "react";

import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { LoaderError } from "@/components/cms/common/loader-error";
import { RenderPageView } from "@/components/site/render/render-page";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { PREVIEW_SOURCE, isPreviewMessage } from "@/lib/cms/common/common";
import { isSupportedLanguage } from "@/lib/shared/language";
import type { RenderModel } from "@/lib/shared/content/render-model";
import { getRenderModel } from "@/lib/cms/publishing/render.functions";
import type { Language } from "@/lib/shared/content/types";

/**
 * Preview of a page with the working copy (docs/cms-dynamic-architecture.md, section 4). Full
 * screen, without the backoffice around it (see the admin layout), never indexed. Opened alone it
 * shows what is saved; inside the page editor it also follows what is being typed.
 */
export const Route = createFileRoute("/admin/_app/(cms)/site/preview/$pageId")({
  head: adminHead("Pré-visualização do site"),
  validateSearch: (search: Record<string, unknown>): { lang?: Language | undefined } => {
    const lang = typeof search["lang"] === "string" ? search["lang"] : "";
    return isSupportedLanguage(lang) ? { lang } : {};
  },
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: ({ params }) => getRenderModel({ data: { pageId: params.pageId } }),
  pendingComponent: () => (
    <div className="p-6">
      <PageSkeleton rows={4} />
    </div>
  ),
  component: PreviewPage,
});

function PreviewPage() {
  const result = Route.useLoaderData();
  const search = Route.useSearch();
  const [language, setLanguage] = useState<Language>(search.lang ?? "pt");
  const [live, setLive] = useState<RenderModel | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !isPreviewMessage(event.data)) return;
      if (event.data.type === "model") {
        setLive(event.data.model);
        setLanguage(event.data.language);
        if (event.data.focusBlockId) {
          document
            .querySelector(`[data-block="${CSS.escape(event.data.focusBlockId)}"]`)
            ?.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      }
    };
    window.addEventListener("message", onMessage);
    if (window.parent !== window) {
      window.parent.postMessage({ source: PREVIEW_SOURCE, type: "ready" }, window.location.origin);
    }
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!result.ok) {
    return (
      <div className="p-6">
        <LoaderError
          title="Não foi possível carregar a pré-visualização"
          message={result.message}
        />
      </div>
    );
  }

  return (
    <>
      <RenderPageView
        model={live ?? result.model}
        language={language}
        onLanguageChange={setLanguage}
      />
      <p
        role="status"
        className="fixed bottom-3 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full bg-tinta px-4 py-2 text-xs font-medium text-areia shadow-lg"
      >
        <Eye className="size-4" aria-hidden />
        Pré-visualização — não publicado
      </p>
    </>
  );
}
