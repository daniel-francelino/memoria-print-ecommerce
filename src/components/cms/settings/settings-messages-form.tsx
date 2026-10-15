import { MessageCircle } from "lucide-react";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { translatableErrors, useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import { type Language, type SettingRecord } from "@/lib/shared/content/types";
import { MessagePreview } from "@/components/cms/settings/settings-message-preview";
import { VariableChips } from "@/components/cms/settings/settings-variable-chips";

const MESSAGE_FIELDS = [
  {
    key: "generic",
    label: "Mensagem geral",
    hint: "Botões de contato do site.",
  },
  {
    key: "custom",
    label: "Print personalizado",
    hint: "Convite para encomendar um print personalizado.",
  },
  {
    key: "perPrint",
    label: "Mensagem do botão de cada print",
    hint: "Aberta pelo botão de cada print. Use {{print}} onde deve aparecer o nome do print.",
  },
] as const;

export function MessagesForm({
  record,
  active,
  canEdit,
}: {
  record: SettingRecord<"message_templates">;
  active: Language[];
  canEdit: boolean;
}) {
  const form = useSettingForm(record);
  const disabled = !canEdit || form.busy;
  const change = (key: (typeof MESSAGE_FIELDS)[number]["key"]) => (lang: Language, text: string) =>
    form.update({ [key]: { ...form.value[key], [lang]: text } });

  return (
    <SettingFormCard
      form={form}
      icon={MessageCircle}
      title="Mensagens do WhatsApp"
      description="Texto que já vem escrito quando alguém abre o WhatsApp a partir do site. Variáveis possíveis: {{print}} e {{collection}}."
      canEdit={canEdit}
      languages={active}
    >
      <div className="space-y-8">
        {MESSAGE_FIELDS.map((field) => (
          <div key={field.key} className="space-y-2">
            <TranslatableField
              id={field.key}
              label={field.label}
              hint={field.hint}
              required
              rows={2}
              maxLength={300}
              value={form.value[field.key]}
              onChange={change(field.key)}
              activeLanguages={active}
              errors={translatableErrors(form.errors, field.key)}
              disabled={disabled}
            />
            {field.key === "perPrint" ? (
              <VariableChips
                variables={["print", "collection"]}
                disabled={disabled}
                onInsert={(lang, variable) =>
                  change(field.key)(lang, `${form.value[field.key][lang]} ${variable}`.trimStart())
                }
              />
            ) : null}
            <MessagePreview template={form.value[field.key]} />
          </div>
        ))}
      </div>
    </SettingFormCard>
  );
}
