import { Megaphone } from "lucide-react";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { translatableErrors, useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { type Language, type SettingRecord } from "@/lib/shared/content/types";
import { AnnouncementStatus } from "@/components/cms/settings/settings-announcement-status";

export function AnnouncementForm({
  record,
  active,
  canEdit,
}: {
  record: SettingRecord<"announcement">;
  active: Language[];
  canEdit: boolean;
}) {
  const form = useSettingForm(record);
  const disabled = !canEdit || form.busy;
  const setText = (lang: Language, text: string) =>
    form.update({ text: { ...form.value.text, [lang]: text } });

  return (
    <SettingFormCard
      form={form}
      icon={Megaphone}
      title="Faixa de aviso"
      description="Uma frase curta no topo do site, por exemplo «Estaremos na feira X este sábado». Só aparece quando está ativada e dentro das datas."
      canEdit={canEdit}
      languages={active}
    >
      <div className="flex min-h-11 items-center gap-3">
        <Switch
          id="announcement-enabled"
          checked={form.value.enabled}
          disabled={disabled}
          onCheckedChange={(enabled) => form.update({ enabled })}
        />
        <Label htmlFor="announcement-enabled" className="font-normal">
          {form.value.enabled ? "Ativada" : "Desativada"}
        </Label>
      </div>

      <AnnouncementStatus value={form.value} />

      <TranslatableField
        id="text"
        label="Texto do aviso"
        required={form.value.enabled}
        rows={2}
        maxLength={140}
        value={form.value.text}
        onChange={setText}
        activeLanguages={active}
        errors={translatableErrors(form.errors, "text")}
        disabled={disabled}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <DatePickerField
          id="startsOn"
          label="Mostrar a partir de"
          value={form.value.startsOn ?? ""}
          onChange={(value) => form.update({ startsOn: value || null })}
          error={form.errors["startsOn"]}
          disabled={disabled}
          clearable
        />
        <DatePickerField
          id="endsOn"
          label="Mostrar até"
          value={form.value.endsOn ?? ""}
          onChange={(value) => form.update({ endsOn: value || null })}
          error={form.errors["endsOn"]}
          disabled={disabled}
          clearable
        />
      </div>
    </SettingFormCard>
  );
}
