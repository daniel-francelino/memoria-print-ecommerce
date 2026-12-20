import { useState } from "react";
import { ExternalLink, Phone } from "lucide-react";
import { TextField } from "@/components/shared/admin/form-fields";
import { PhoneField } from "@/components/shared/admin/phone-field";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import { maskEmail } from "@/lib/shared/format";
import { splitPhone } from "@/lib/shared/phone";
import type { SettingRecord } from "@/lib/shared/content/types";

export function ContactsForm({
  record,
  canEdit,
}: {
  record: SettingRecord<"contacts">;
  canEdit: boolean;
}) {
  const form = useSettingForm(record);
  const disabled = !canEdit || form.busy;
  const [country, setCountry] = useState<string>(
    () => splitPhone(`+${record.value.whatsapp}`).country,
  );
  return (
    <SettingFormCard
      form={form}
      icon={Phone}
      title="Contatos"
      description="Usados nos botões de WhatsApp e email e nos endereços do site."
      canEdit={canEdit}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <PhoneField
          id="whatsapp"
          label="WhatsApp"
          required
          tip={{
            label: "Sobre o WhatsApp",
            content:
              "Escolha o país e digite o número. Os botões de WhatsApp do site abrem a conversa com ele.",
          }}
          value={`+${form.value.whatsapp}`}
          country={country}
          onChange={({ phone, country: next }) => {
            setCountry(next);
            form.update({ whatsapp: phone.replace(/\D/g, "") });
          }}
          error={form.errors["whatsapp"]}
          disabled={disabled}
        />
        <TextField
          id="email"
          label="Email"
          required
          type="email"
          value={form.value.email}
          onValueChange={(email) => form.update({ email: maskEmail(email) })}
          maxLength={120}
          error={form.errors["email"]}
          disabled={disabled}
        />
        {form.value.whatsapp.length >= 8 ? (
          <p className="text-sm sm:col-span-2">
            <a
              href={`https://wa.me/${form.value.whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 text-azul underline-offset-4 hover:underline"
            >
              <ExternalLink className="size-4" aria-hidden />
              Testar este número no WhatsApp
            </a>
          </p>
        ) : null}
        <div className="sm:col-span-2">
          <TextField
            id="siteUrl"
            label="Endereço do site (somente referência)"
            required
            tip={{
              label: "Sobre o endereço do site",
              content:
                "Apenas informativo. Os endereços canônicos, o sitemap, o robots.txt e o llms.txt usam a variável de ambiente SITE_URL do servidor.",
            }}
            value={form.value.siteUrl}
            onValueChange={(siteUrl) => form.update({ siteUrl: siteUrl.trim() })}
            maxLength={200}
            error={form.errors["siteUrl"]}
            disabled
          />
        </div>
      </div>
    </SettingFormCard>
  );
}
