import { useQuery } from "@tanstack/react-query";
import { Languages } from "lucide-react";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { LANGUAGE_FLAGS, LANGUAGE_LABELS } from "@/lib/shared/language";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import type { Language } from "@/lib/shared/content/types";
import { useEditingLanguage } from "@/hooks/cms/editor/use-language-scope";
import { QueryKey } from "@/lib/shared/query-keys";

export function EditingLanguageSelect() {
  const [language, setLanguage] = useEditingLanguage();
  const settings = useQuery({
    queryKey: [QueryKey.SiteActiveLanguages],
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
              <CountryFlag code={LANGUAGE_FLAGS[code]} />
              {LANGUAGE_LABELS[code]}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
