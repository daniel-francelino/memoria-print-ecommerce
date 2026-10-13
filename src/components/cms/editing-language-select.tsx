import { useQuery } from "@tanstack/react-query";
import { Languages } from "lucide-react";

import { CountryFlag } from "@/components/admin/country-flag";
import { useEditingLanguage } from "@/components/cms/language-scope";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LANGUAGE_LABELS } from "@/lib/language";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { Language } from "@/lib/site/types";

/** Flag shown for each language (the flag of the country whose spelling the site uses). */
const FLAGS: Record<Language, string> = { pt: "BR", en: "GB", es: "ES" };

/**
 * «Which language am I editing?», always visible in the top bar of the Site space: every form and
 * the preview show this language, so it is never a guess. Hidden while the site has only one.
 */
export function EditingLanguageSelect() {
  const [language, setLanguage] = useEditingLanguage();
  const settings = useQuery({
    queryKey: ["site-active-languages"],
    queryFn: () => getSiteSettings(),
    staleTime: 60_000,
  });
  const active: Language[] = settings.data?.ok
    ? settings.data.settings.languages.value.active
    : ["pt"];
  if (active.length < 2) return null;
  const current = active.includes(language) ? language : (active[0] ?? "pt");

  return (
    <Select value={current} onValueChange={(value) => setLanguage(value as Language)}>
      <SelectTrigger
        aria-label="Idioma em edição"
        title="Idioma em edição: os campos e a pré-visualização seguem este idioma"
        className="h-9 w-auto min-w-[9.5rem] gap-2 rounded-full pointer-coarse:h-11"
      >
        <Languages className="size-4 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {active.map((code) => (
          <SelectItem key={code} value={code}>
            <span className="flex items-center gap-2">
              <CountryFlag code={FLAGS[code]} />
              {LANGUAGE_LABELS[code]}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
