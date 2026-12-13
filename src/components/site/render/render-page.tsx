import type { ReactNode } from "react";
import { layoutFor, type RenderModel } from "@/lib/shared/content/render-model";
import type { Language } from "@/lib/shared/content/types";
import { BlockView } from "./blocks";
import { RenderProvider } from "./context";
import { LayoutView } from "./layouts";

export function RenderPageView({
  model,
  language,
  onLanguageChange,
  preferences,
}: {
  model: RenderModel;
  language: Language;
  onLanguageChange: (language: Language) => void;
  preferences?: ReactNode;
}) {
  const { site, page } = model;
  const header = layoutFor(site, page, "header");
  const footer = layoutFor(site, page, "footer");
  return (
    <RenderProvider
      site={site}
      language={language}
      onLanguageChange={onLanguageChange}
      preferences={preferences}
    >
      <div className="min-h-screen bg-areia text-tinta">
        {header ? <LayoutView layout={header} /> : null}
        <main>
          {page.blocks
            .filter((block) => block.visible)
            .map((block) => (
              <BlockView key={block.id} block={block} />
            ))}
        </main>
        {footer ? <LayoutView layout={footer} /> : null}
      </div>
    </RenderProvider>
  );
}
