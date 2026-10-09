import { createFileRoute } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { useEffect, useState } from "react";

import { EmptyState } from "@/components/admin/empty-state";
import { SitePreview } from "@/components/cms/site-preview";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { isSupportedLanguage } from "@/lib/language";
import {
  PREVIEW_SOURCE,
  isPreviewMessage,
  type PreviewBlock,
  type PreviewSettings,
} from "@/lib/site/common";
import { getSitePage } from "@/lib/site/pages.functions";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { Language, SitePageKey } from "@/lib/site/types";

/**
 * Preview of a page with the working copy (docs/cms-site.md, section 10.4). Full screen, without the
 * backoffice around it (see the admin layout), never indexed. Opened alone it shows what is saved;
 * inside the page editor it also follows what is being typed.
 */
export const Route = createFileRoute("/admin/_app/site/preview/$pageKey")({
  head: adminHead("Pré-visualização do site"),
  validateSearch: (search: Record<string, unknown>): { lang?: Language | undefined } => {
    const lang = typeof search["lang"] === "string" ? search["lang"] : "";
    return isSupportedLanguage(lang) ? { lang } : {};
  },
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: async ({ params }) => {
    const page: SitePageKey = params.pageKey === "catalog" ? "catalog" : "home";
    const [result, settings] = await Promise.all([
      getSitePage({ data: { page } }),
      getSiteSettings(),
    ]);
    return { page, result, settings };
  },
  component: PreviewPage,
});

function PreviewPage() {
  const { page, result, settings } = Route.useLoaderData();
  const search = Route.useSearch();
  const [language, setLanguage] = useState<Language>(search.lang ?? "pt");
  const [draft, setDraft] = useState<{ blocks: PreviewBlock[]; settings: PreviewSettings } | null>(
    null,
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !isPreviewMessage(event.data)) return;
      if (event.data.type === "draft") {
        setDraft({ blocks: event.data.blocks, settings: event.data.settings });
        setLanguage(event.data.language);
      }
    };
    window.addEventListener("message", onMessage);
    if (window.parent !== window) {
      window.parent.postMessage({ source: PREVIEW_SOURCE, type: "ready" }, window.location.origin);
    }
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!result.ok || !settings.ok) {
    return (
      <div className="p-6">
        <EmptyState
          title="Não foi possível carregar a pré-visualização"
          description={!result.ok ? result.message : !settings.ok ? settings.message : ""}
        />
      </div>
    );
  }

  const blocks =
    draft?.blocks ??
    [...result.blocks]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((block) => ({ type: block.type, visible: block.visible, content: block.content }));
  const values = draft?.settings ?? {
    navigation: settings.settings.navigation.value,
    footer: settings.settings.footer.value,
    labels: settings.settings.labels.value,
    message_templates: settings.settings.message_templates.value,
  };

  return (
    <>
      <SitePreview
        page={page}
        blocks={blocks}
        settings={values}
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
