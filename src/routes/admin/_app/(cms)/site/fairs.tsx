import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, Pencil, Save, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { TextField } from "@/components/shared/admin/form-fields";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SiteStateBadge, useSiteState } from "@/components/cms/publishing/site-state-badge";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDate } from "@/lib/shared/format";
import { listSiteFairs, saveSiteFairListing } from "@/lib/cms/fairs/fairs.functions";
import { saveFairListingSchema } from "@/lib/shared/content/schemas";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import type { Language, SiteFairListing } from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(cms)/site/fairs")({
  head: adminHead("Próximas feiras no site"),
  beforeLoad: ({ context }) => {
    requireAction(context, "site.view");
    requireAction(context, "fairs.view");
  },
  component: FairsPage,
});

const statusLabels: Record<string, string> = {
  evaluating: "Em avaliação",
  applied: "Candidatura enviada",
  confirmed: "Confirmada",
  held: "Realizada",
  cancelled: "Cancelada",
  rejected: "Recusada",
};

const datesOf = (fair: SiteFairListing) =>
  !fair.startsOn
    ? "Sem data"
    : !fair.endsOn || fair.endsOn === fair.startsOn
      ? formatDate(`${fair.startsOn}T12:00:00`)
      : `${formatDate(`${fair.startsOn}T12:00:00`)} – ${formatDate(`${fair.endsOn}T12:00:00`)}`;

/** Why a marked edition does not go to the site (yet), or null when it does. */
const offSiteReason = (fair: SiteFairListing) => {
  if (fair.eligible) return null;
  if (!fair.startsOn) return "Sem data de início na agenda.";
  if (fair.status !== "confirmed") return "Só edições confirmadas vão para o site.";
  return "A edição já terminou: sai na próxima publicação.";
};

function FairsPage() {
  const { auth } = Route.useRouteContext();
  const canEdit = can(auth, "site.edit");
  const [editing, setEditing] = useState<SiteFairListing | null>(null);
  const fairs = useQuery({ queryKey: ["site-fairs"], queryFn: () => listSiteFairs() });
  const settings = useQuery({ queryKey: ["site-settings"], queryFn: () => getSiteSettings() });
  const active: Language[] = settings.data?.ok
    ? settings.data.settings.languages.value.active
    : ["pt"];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Próximas feiras"
        description="Escolha que edições da agenda aparecem no site. Aparecem nas páginas que tenham o bloco «Próximas feiras» e valem a partir da próxima publicação."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Próximas feiras" }]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />

      <SectionCard padding="sm" as="p" className="text-sm text-muted-foreground">
        Vão para o site só o nome, as datas, o local e a nota que escrever aqui. Nunca custos,
        candidaturas, notas internas ou resultados. Edições que ainda não estão confirmadas podem
        ser marcadas desde já: entram no site quando forem confirmadas na{" "}
        <Link to="/admin/fairs" className="text-azul underline-offset-4 hover:underline">
          agenda de feiras
        </Link>{" "}
        e você publicar.
      </SectionCard>

      {fairs.isLoading ? (
        <ListSkeleton rows={4} />
      ) : !fairs.data?.ok ? (
        <EmptyState
          title="Não foi possível carregar a agenda"
          description={fairs.data?.message ?? "Tente de novo."}
        />
      ) : fairs.data.fairs.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Nenhuma feira por vir na agenda"
          description="As edições com data futura que criar na agenda de feiras aparecem aqui."
        />
      ) : (
        <ul className="space-y-3">
          {fairs.data.fairs.map((fair) => {
            const reason = fair.published ? offSiteReason(fair) : null;
            return (
              <SectionCard
                padding="sm"
                as="li"
                className="flex flex-wrap items-center gap-3"
                key={fair.fairId}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex items-center gap-1.5 font-medium text-foreground">
                    {[fair.name, fair.edition].filter(Boolean).join(" · ")}
                    {reason ? <WarningTip label={reason} /> : null}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {datesOf(fair)} · {fair.place || fair.venue || "Sem local"} ·{" "}
                    {statusLabels[fair.status] ?? fair.status}
                  </p>
                  {fair.note.pt ? (
                    <p className="text-sm text-muted-foreground">{fair.note.pt}</p>
                  ) : null}
                </div>
                <FairState fair={fair} />
                {canEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditing(fair)}
                  >
                    <Pencil aria-hidden />
                    Editar
                  </Button>
                ) : null}
              </SectionCard>
            );
          })}
        </ul>
      )}

      {editing ? (
        <FairDialog
          key={editing.fairId}
          fair={editing}
          active={active}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await fairs.refetch();
          }}
        />
      ) : null}
    </div>
  );
}

function FairDialog({
  fair,
  active,
  onClose,
  onSaved,
}: {
  fair: SiteFairListing;
  active: Language[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [published, setPublished] = useState(fair.published);
  const [place, setPlace] = useState(fair.place ?? "");
  const [note, setNote] = useState(fair.note);
  const { formRef, errors, busy, error, submit } = useFormSubmit();

  async function save(event: FormEvent) {
    event.preventDefault();
    await submit(
      saveFairListingSchema,
      { fairId: fair.fairId, published, place, note, version: fair.version },
      (data) => saveSiteFairListing({ data }),
      async () => {
        toast.success("Feira salva. Publique para levá-la ao site.");
        await onSaved();
      },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="size-5 text-muted-foreground" aria-hidden="true" />
            {[fair.name, fair.edition].filter(Boolean).join(" · ")}
          </DialogTitle>
          <DialogDescription>{datesOf(fair)}</DialogDescription>
        </DialogHeader>
        <form ref={formRef} className="space-y-5" noValidate onSubmit={(event) => void save(event)}>
          <div className="flex min-h-11 items-center gap-3">
            <Switch
              id="fair-published"
              checked={published}
              disabled={busy}
              onCheckedChange={setPublished}
            />
            <Label htmlFor="fair-published" className="font-normal">
              {published ? "Despublicar" : "Publicar"}
            </Label>
          </div>
          <TextField
            id="fair-place"
            label="Local no site"
            value={place}
            onValueChange={setPlace}
            maxLength={120}
            placeholder={fair.venue ?? "Porto · Mercado do Bolhão"}
            hint={
              fair.venue
                ? `Em branco: «${fair.venue}» (o local da agenda).`
                : "Cidade e lugar, como as pessoas o conhecem."
            }
            error={errors["place"]}
            disabled={busy}
          />
          <TranslatableField
            id="fair-note"
            label="Nota"
            maxLength={160}
            value={note}
            onChange={(lang, text) => setNote((current) => ({ ...current, [lang]: text }))}
            activeLanguages={active}
            errors={errors["note"] ? { pt: errors["note"] } : {}}
            hint="Por exemplo: «Banca 12, junto à entrada principal»."
            disabled={busy}
          />
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="submit" loading={busy}>
              <Save aria-hidden="true" />
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Where a fair stands on the site; an edition that is not eligible (yet, or any more) is not on it. */
function FairState({ fair }: { fair: SiteFairListing }) {
  const state = useSiteState("fair", fair.fairId, fair.published, fair.eligible);
  return <SiteStateBadge state={state} />;
}
