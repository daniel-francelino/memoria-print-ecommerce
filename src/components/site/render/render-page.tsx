import { layoutFor, type RenderModel } from "@/lib/shared/content/render-model";
import type { Language } from "@/lib/shared/content/types";

import { BlockView } from "./blocks";
import { RenderProvider } from "./context";
import { LayoutView } from "./layouts";

/**
 * A page as the site shows it: its header, its visible blocks and its footer, from the model. The
 * preview in the backoffice and the public site both draw pages through this component
 * (docs/cms-dynamic-architecture.md, section 4), so they cannot drift apart.
 */
export function RenderPageView({
  model,
  language,
  onLanguageChange,
}: {
  model: RenderModel;
  language: Language;
  onLanguageChange: (language: Language) => void;
}) {
  const { site, page } = model;
  const header = layoutFor(site, page, "header");
  const footer = layoutFor(site, page, "footer");
  return (
    <RenderProvider site={site} language={language} onLanguageChange={onLanguageChange}>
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
