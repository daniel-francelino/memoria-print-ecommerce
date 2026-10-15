import { useLanguageScope } from "@/components/cms/editor/language-scope";
import type { Translatable } from "@/lib/shared/content/types";

/** The message as the person on WhatsApp would receive it, with an example print. */
export function MessagePreview({ template }: { template: Translatable }) {
  const scope = useLanguageScope();
  const lang = scope?.language ?? "pt";
  const text = (template[lang] || template.pt)
    .replaceAll("{{print}}", "Praia do Futuro")
    .replaceAll("{{collection}}", "Fortaleza by the Sea");
  return (
    <p className="rounded-xl bg-areia-clara px-3 py-2 text-xs text-muted-foreground">
      <span className="font-medium text-foreground">Exemplo no WhatsApp:</span> {text || "—"}
    </p>
  );
}
