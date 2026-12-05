import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type LucideIcon, Languages, Megaphone, MessageCircle, Phone } from "lucide-react";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import type { SettingsTab } from "@/lib/cms/common/locations";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import { ContactsForm } from "@/components/cms/settings/settings-contacts-form";
import { SocialForm } from "@/components/cms/settings/settings-social-form";
import { LanguagesForm } from "@/components/cms/settings/settings-languages-form";
import { MessagesForm } from "@/components/cms/settings/settings-messages-form";
import { AnnouncementForm } from "@/components/cms/settings/settings-announcement-form";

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
  beforeLoad: ({ context }) => requireAction(context, Action.Site.View),
  loader: () => getSiteSettings(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: SiteSettingsPage,
});

function SiteSettingsPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const { tab = "contacts" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const canEdit = can(auth, Action.Site.Settings);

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
