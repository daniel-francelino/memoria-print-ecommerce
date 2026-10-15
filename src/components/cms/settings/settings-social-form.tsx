import { Share2 } from "lucide-react";
import { TextField } from "@/components/shared/admin/form-fields";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import { type SettingRecord } from "@/lib/shared/content/types";

const SOCIAL_FIELDS = [
  { key: "instagram", label: "Instagram", placeholder: "https://www.instagram.com/…" },
  { key: "pinterest", label: "Pinterest", placeholder: "https://www.pinterest.com/…" },
  { key: "tiktok", label: "TikTok", placeholder: "https://www.tiktok.com/@…" },
] as const;

export function SocialForm({
  record,
  canEdit,
}: {
  record: SettingRecord<"social">;
  canEdit: boolean;
}) {
  const form = useSettingForm(record);
  const disabled = !canEdit || form.busy;
  return (
    <SettingFormCard
      form={form}
      icon={Share2}
      title="Redes sociais"
      description="Deixe em branco as redes que a marca não usa: não aparecem no site."
      canEdit={canEdit}
    >
      <div className="grid gap-4">
        {SOCIAL_FIELDS.map((field) => (
          <TextField
            key={field.key}
            id={field.key}
            label={field.label}
            placeholder={field.placeholder}
            value={form.value[field.key]}
            onValueChange={(text) => form.update({ [field.key]: text.trim() })}
            maxLength={200}
            error={form.errors[field.key]}
            disabled={disabled}
          />
        ))}
      </div>
    </SettingFormCard>
  );
}
