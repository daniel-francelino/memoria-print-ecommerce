import { Languages } from "lucide-react";
import { SelectField } from "@/components/shared/admin/form-fields";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { LANGUAGE_FLAGS, LANGUAGE_LABELS } from "@/lib/shared/language";
import { SUPPORTED_LANGUAGES, type Language, type SettingRecord } from "@/lib/shared/content/types";

export function LanguagesForm({
  record,
  canEdit,
}: {
  record: SettingRecord<"languages">;
  canEdit: boolean;
}) {
  const form = useSettingForm(record);
  const disabled = !canEdit || form.busy;
  const { active, fallback } = form.value;

  const toggle = (lang: Language, on: boolean) => {
    const next = SUPPORTED_LANGUAGES.filter((item) => (item === lang ? on : active.includes(item)));
    form.update({ active: next, fallback: next.includes(fallback) ? fallback : "pt" });
  };

  return (
    <SettingFormCard
      form={form}
      icon={Languages}
      title="Idiomas"
      description="Os idiomas em que o site pode ser lido e o que mostrar a quem usa outro."
      canEdit={canEdit}
    >
      <FieldGroup
        legend="Idiomas do site"
        tip={{
          label: "Sobre os idiomas do site",
          content: (
            <>
              O português é a língua de referência e está sempre ativo. Desativar um idioma não
              apaga os textos já escritos.
            </>
          ),
        }}
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <div key={lang} className="flex min-h-11 items-center gap-3">
            <Checkbox
              id={`lang-${lang}`}
              checked={active.includes(lang)}
              disabled={disabled || lang === "pt"}
              onCheckedChange={(checked) => toggle(lang, checked === true)}
            />
            <Label htmlFor={`lang-${lang}`} className="flex items-center gap-2 font-normal">
              <CountryFlag code={LANGUAGE_FLAGS[lang]} />
              {LANGUAGE_LABELS[lang]}
              {lang === "pt" ? (
                <span className="ml-2 text-xs text-muted-foreground">(referência)</span>
              ) : null}
            </Label>
          </div>
        ))}
        {form.errors["active"] ? (
          <p className="text-xs text-destructive">{form.errors["active"]}</p>
        ) : null}
      </FieldGroup>

      <div className="max-w-xs">
        <SelectField
          id="fallback"
          label="Idioma alternativo"
          tip={{
            label: "O que é o idioma alternativo",
            content:
              "Idioma mostrado a quem visita com o navegador em um idioma que o site não oferece.",
          }}
          value={fallback}
          onValueChange={(value) => form.update({ fallback: value as Language })}
          options={active.map((lang) => ({
            value: lang,
            label: LANGUAGE_LABELS[lang],
            icon: <CountryFlag code={LANGUAGE_FLAGS[lang]} />,
          }))}
          error={form.errors["fallback"]}
          disabled={disabled}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex min-h-11 items-center gap-3">
          <Switch
            id="lang-in-url"
            checked={form.value.inUrl ?? false}
            disabled={disabled}
            onCheckedChange={(inUrl) => form.update({ inUrl })}
          />
          <Label htmlFor="lang-in-url" className="font-normal">
            Idioma no endereço (/pt, /en, /es)
          </Label>
          <InfoTip label="Sobre o idioma no endereço">
            Cada idioma passa a ter o seu endereço (/pt, /en, /es), inclusive o idioma alternativo.
            Quem entra sem idioma no endereço é levado ao idioma que já escolheu ou ao do navegador
            e, se não houver, ao alternativo. O sitemap indica aos buscadores as versões de cada
            página (hreflang).
          </InfoTip>
        </div>
      </div>
    </SettingFormCard>
  );
}
