import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  type LucideIcon,
  CalendarClock,
  CalendarX,
  CircleCheck,
  CircleOff,
  ExternalLink,
  Languages,
  Megaphone,
  MessageCircle,
  Phone,
  Share2,
} from "lucide-react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { LoaderError } from "@/components/cms/common/loader-error";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { PhoneField } from "@/components/shared/admin/phone-field";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import type { SettingsTab } from "@/lib/cms/common/locations";
import { useEditingLanguage, useLanguageScope } from "@/components/cms/editor/language-scope";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { translatableErrors, useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDate, maskEmail } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { LANGUAGE_FLAGS, LANGUAGE_LABELS } from "@/lib/shared/language";
import { splitPhone } from "@/lib/shared/phone";
import { SITE_INTEGRATION_PENDING } from "@/lib/cms/common/integration";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import {
  SUPPORTED_LANGUAGES,
  type Language,
  type SettingRecord,
  type Translatable,
} from "@/lib/shared/content/types";

const TABS: { value: SettingsTab; label: string; icon: LucideIcon }[] = [
  { value: "contacts", label: "Contatos e redes", icon: Phone },
  { value: "languages", label: "Idiomas", icon: Languages },
  { value: "messages", label: "Mensagens", icon: MessageCircle },
  { value: "announcement", label: "Aviso", icon: Megaphone },
];

export const Route = createFileRoute("/admin/_app/(cms)/site/settings")({
  head: adminHead("Configurações do site"),
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab | undefined } => {
    const tab = TABS.find((item) => item.value === search["tab"])?.value;
    return tab ? { tab } : {};
  },
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: () => getSiteSettings(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: SiteSettingsPage,
});

function SiteSettingsPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const { tab = "contacts" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const canEdit = can(auth, "site.settings");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
        description="Contatos, redes, idiomas, mensagens do WhatsApp e faixa de aviso do site."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Configurações" }]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />

      {!result.ok ? (
        <LoaderError title="Não foi possível carregar as configurações" message={result.message} />
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) =>
            void navigate({ search: { tab: value as SettingsTab }, replace: true })
          }
        >
          <TabsList className="h-auto flex-wrap justify-start">
            {TABS.map((item) => (
              <TabsTrigger key={item.value} value={item.value} className="gap-2">
                <item.icon className="size-4" aria-hidden="true" />
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="contacts" className="mt-4 space-y-6">
            <ContactsForm
              key={result.settings.contacts.version}
              record={result.settings.contacts}
              canEdit={canEdit}
            />
            <SocialForm
              key={result.settings.social.version}
              record={result.settings.social}
              canEdit={canEdit}
            />
          </TabsContent>
          <TabsContent value="languages" className="mt-4">
            <LanguagesForm
              key={result.settings.languages.version}
              record={result.settings.languages}
              canEdit={canEdit}
            />
          </TabsContent>
          <TabsContent value="messages" className="mt-4">
            <MessagesForm
              key={result.settings.message_templates.version}
              record={result.settings.message_templates}
              active={result.settings.languages.value.active}
              canEdit={canEdit}
            />
          </TabsContent>
          <TabsContent value="announcement" className="mt-4">
            <AnnouncementForm
              key={result.settings.announcement.version}
              record={result.settings.announcement}
              active={result.settings.languages.value.active}
              canEdit={canEdit}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function ContactsForm({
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
            label="Endereço do site"
            required
            tip={{
              label: "Sobre o endereço do site",
              content:
                "Usado nos endereços canônicos e nos compartilhamentos (ex.: https://memoriaprint.pt).",
            }}
            value={form.value.siteUrl}
            onValueChange={(siteUrl) => form.update({ siteUrl: siteUrl.trim() })}
            maxLength={200}
            error={form.errors["siteUrl"]}
            disabled={disabled}
          />
        </div>
      </div>
    </SettingFormCard>
  );
}

const SOCIAL_FIELDS = [
  { key: "instagram", label: "Instagram", placeholder: "https://www.instagram.com/…" },
  { key: "pinterest", label: "Pinterest", placeholder: "https://www.pinterest.com/…" },
  { key: "tiktok", label: "TikTok", placeholder: "https://www.tiktok.com/@…" },
] as const;

function SocialForm({ record, canEdit }: { record: SettingRecord<"social">; canEdit: boolean }) {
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

function LanguagesForm({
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
      <fieldset className="space-y-3">
        <legend className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          Idiomas do site
          <InfoTip label="Sobre os idiomas do site">
            O português é a língua de referência e está sempre ativo. Desativar um idioma não apaga
            os textos já escritos.
          </InfoTip>
        </legend>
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
      </fieldset>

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
            disabled={disabled || SITE_INTEGRATION_PENDING}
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
          {SITE_INTEGRATION_PENDING ? (
            <span className="rounded-full border border-azul px-2 py-0.5 text-xs text-azul">
              Integração pendente
            </span>
          ) : null}
        </div>
      </div>
    </SettingFormCard>
  );
}

/** Buttons that put a variable at the end of the message in the language being edited. */
function VariableChips({
  variables,
  onInsert,
  disabled,
}: {
  variables: string[];
  onInsert: (language: Language, variable: string) => void;
  disabled: boolean;
}) {
  const scope = useLanguageScope();
  if (!scope) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Inserir:</span>
      {variables.map((variable) => (
        <Button
          key={variable}
          type="button"
          size="sm"
          variant="outline"
          className="min-h-9"
          disabled={disabled}
          onClick={() => onInsert(scope.language, `{{${variable}}}`)}
        >
          {`{{${variable}}}`}
        </Button>
      ))}
    </div>
  );
}

/** The message as the person on WhatsApp would receive it, with an example print. */
function MessagePreview({ template }: { template: Translatable }) {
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

function MessagesForm({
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

function AnnouncementForm({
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
    form.update({ text: { ...form.value.text, [lang]: text } as Translatable });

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

const todayLocal = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

type AnnouncementValue = {
  enabled: boolean;
  text: Translatable;
  startsOn: string | null;
  endsOn: string | null;
};

type AnnouncementState = "off" | "scheduled" | "expired" | "live";

const ANNOUNCEMENT_STATES: Record<
  AnnouncementState,
  { icon: LucideIcon; label: string; badge: string }
> = {
  live: { icon: CircleCheck, label: "No ar", badge: "border-cacto/40 bg-cacto/10 text-cacto" },
  scheduled: {
    icon: CalendarClock,
    label: "Agendada",
    badge: "border-azul/40 bg-azul/10 text-azul",
  },
  expired: {
    icon: CalendarX,
    label: "Expirada",
    badge: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
  off: {
    icon: CircleOff,
    label: "Desativada",
    badge: "border-border bg-muted text-muted-foreground",
  },
};

/**
 * Where the strip stands (off, scheduled, live, expired) in words and colour, and a sample of it
 * with the text of the language being edited, faded while it would not show.
 */
function AnnouncementStatus({ value }: { value: AnnouncementValue }) {
  const [language] = useEditingLanguage();
  const today = todayLocal();
  const date = (day: string) => formatDate(`${day}T12:00:00`);

  const state: AnnouncementState = !value.enabled
    ? "off"
    : value.startsOn && today < value.startsOn
      ? "scheduled"
      : value.endsOn && today > value.endsOn
        ? "expired"
        : "live";
  const detail = {
    off: "Não aparece no site enquanto estiver desativada.",
    scheduled: `Aparece a partir de ${value.startsOn ? date(value.startsOn) : ""}, depois de publicada.`,
    expired: `Terminou em ${value.endsOn ? date(value.endsOn) : ""}: já não aparece.`,
    live: value.endsOn
      ? `Aparece no site depois de publicada, até ${date(value.endsOn)}.`
      : "Aparece no site depois de publicada, sem data para terminar.",
  }[state];
  const { icon: Icon, label, badge } = ANNOUNCEMENT_STATES[state];
  const text = value.text[language]?.trim() || value.text.pt?.trim();

  return (
    <div className="space-y-3 rounded-xl border border-border bg-areia-clara p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={cn("gap-1.5", badge)}>
          <Icon className="size-3" aria-hidden="true" />
          {label}
        </Badge>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
      <div
        aria-label="Exemplo da faixa no topo do site"
        className={cn(
          "rounded-lg bg-terracota px-4 py-2 text-center text-sm text-primary-foreground transition-opacity",
          state !== "live" && "opacity-40",
        )}
      >
        {text || <span className="opacity-80">O texto do aviso aparece aqui.</span>}
      </div>
    </div>
  );
}
