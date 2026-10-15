import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { CalendarClock, Rocket, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";

import { FormError } from "@/components/shared/admin/auth-shell";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { FormSkeleton } from "@/components/shared/admin/skeletons";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/shared/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { useHasUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime } from "@/lib/shared/format";
import { changeLocation } from "@/lib/cms/common/locations";
import {
  INTEGRATION_PENDING_NOTE,
  SITE_INTEGRATION_PENDING,
  releasedText,
} from "@/lib/cms/common/integration";
import {
  cancelScheduledRelease,
  getPendingSiteChanges,
  getSiteOverview,
  publishSite,
} from "@/lib/cms/settings/site.functions";
import { changeLabels } from "@/lib/shared/content/types";

import { SiteIssues } from "./site-issues";
import { LIVE_IDS_KEY } from "./site-state-badge";

/** Query key of the pending-changes count shown on the button. */
export const PENDING_KEY = ["site-pending-count"] as const;

/**
 * «Publicar…» button: only for people who may publish; opens the review before publishing. Shows
 * how many groups of content are waiting to be published, refreshed whenever a page's data reloads
 * (saving a form reloads it), so nobody has to open the dialog just to know.
 */
export function PublishButton({
  label = "Publicar…",
  variant = "default",
  showCount = true,
}: {
  label?: string;
  variant?: "default" | "outline";
  showCount?: boolean;
} = {}) {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const allowed = can(auth, "site.publish");
  const { data } = useQuery({
    queryKey: PENDING_KEY,
    queryFn: () => getPendingSiteChanges(),
    enabled: allowed,
    staleTime: 15_000,
  });

  useEffect(() => {
    if (!allowed) return;
    return router.subscribe("onResolved", () => {
      void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
    });
  }, [allowed, router, queryClient]);

  if (!allowed) return null;
  const pending = data?.ok ? data.pending : 0;

  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>
        <Rocket aria-hidden />
        {label}
        {showCount && pending > 0 ? (
          <span
            className="ml-1 rounded-full bg-primary-foreground/20 px-2 text-xs"
            aria-label={
              pending === 1 ? "1 alteração por publicar" : `${pending} alterações por publicar`
            }
          >
            {pending}
          </span>
        ) : null}
      </Button>
      {open ? <PublishDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** `aaaa-mm-ddThh:mm` in the browser's time, for a `datetime-local` field. */
const localInput = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** The same moment as seen from Lisbon, where the brand's public is (the team may be elsewhere). */
const inLisbon = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("pt-PT", {
    timeZone: "Europe/Lisbon",
    dateStyle: "short",
    timeStyle: "short",
  });
};

const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
};

/**
 * Never publishes blindly: loads the working copy's state when opened, lists what blocks
 * (errors) and what to look at (warnings), the changes since the last release and an optional
 * note. Publishing sends back the hash of what was reviewed.
 */
function PublishDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [liveFrom, setLiveFrom] = useState(() =>
    localInput(new Date(Date.now() + 24 * 60 * 60_000)),
  );
  const [whenError, setWhenError] = useState<string | null>(null);
  const [publishAnyway, setPublishAnyway] = useState(false);
  const unsaved = useHasUnsavedChanges();
  const { busy, run } = useServerAction();
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["site-publish-review"],
    queryFn: () => getSiteOverview(),
    staleTime: 0,
    gcTime: 0,
  });

  const overview = data?.ok ? data.overview : null;
  const errors = overview?.issues.filter((issue) => issue.level === "error") ?? [];
  const nothing = overview
    ? overview.latest !== null && overview.pendingChanges.length === 0
    : false;
  const scheduled = overview?.scheduled ?? null;
  const blocked =
    !overview ||
    errors.length > 0 ||
    nothing ||
    isFetching ||
    scheduled !== null ||
    (unsaved && !publishAnyway);

  async function publish() {
    if (!overview) return;
    let start: string | undefined;
    if (when === "later") {
      const date = new Date(liveFrom);
      const ahead = date.getTime() - Date.now();
      if (Number.isNaN(ahead) || ahead < 5 * 60_000 || ahead > 90 * 24 * 60 * 60_000) {
        setWhenError("Escolha uma data entre daqui a 5 minutos e os próximos 90 dias.");
        return;
      }
      start = date.toISOString();
    }
    setWhenError(null);
    const done = await run(
      () =>
        publishSite({
          data: {
            draftHash: overview.draftHash,
            note: note.trim() || undefined,
            ...(start ? { liveFrom: start } : {}),
          },
        }),
      {
        success: (result) =>
          start
            ? `Versão nº ${result.number} agendada para ${formatDateTime(start)}.`
            : releasedText(result.number),
        after: async () => {
          await queryClient.invalidateQueries({ queryKey: LIVE_IDS_KEY });
          await router.invalidate();
        },
      },
    );
    if (done) onClose();
    else void refetch();
  }

  async function cancelSchedule() {
    if (!scheduled) return;
    await run(() => cancelScheduledRelease({ data: { releaseId: scheduled.id } }), {
      success: `Agendamento da versão nº ${scheduled.number} cancelado. As alterações continuam por publicar.`,
      after: async () => {
        await router.invalidate();
        await refetch();
      },
    });
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Rocket className="size-5 text-muted-foreground" aria-hidden="true" />
            Publicar o site
          </DialogTitle>
          <DialogDescription>
            Cria uma nova versão com o conteúdo salvo. As versões anteriores ficam no histórico e
            podem ser restauradas.{SITE_INTEGRATION_PENDING ? ` ${INTEGRATION_PENDING_NOTE}` : ""}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <FormSkeleton fields={3} />
        ) : !data?.ok ? (
          <FormError message={data?.message ?? "Não foi possível verificar o conteúdo."} />
        ) : overview ? (
          <div className="space-y-5">
            {unsaved ? (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-terracota-escura/50 bg-card px-3 py-3 text-sm"
              >
                <p className="flex items-center gap-2 font-medium text-terracota-escura">
                  <TriangleAlert className="size-4 shrink-0" aria-hidden />
                  Há alterações por salvar nesta tela
                </p>
                <p className="text-muted-foreground">
                  A publicação usa só o que já foi salvo: o que está escrito e não salvo fica de
                  fora. Feche este diálogo, salve e volte a publicar.
                </p>
                <div className="flex min-h-9 items-center gap-2">
                  <Checkbox
                    id="publish-anyway"
                    checked={publishAnyway}
                    onCheckedChange={(checked) => setPublishAnyway(checked === true)}
                    disabled={busy}
                  />
                  <Label htmlFor="publish-anyway" className="font-normal">
                    Publicar mesmo assim, sem essas alterações
                  </Label>
                </div>
              </div>
            ) : null}
            {scheduled ? (
              <div className="space-y-2 rounded-xl border border-amarelo bg-card px-3 py-3 text-sm">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <CalendarClock className="size-4 text-terracota-escura" aria-hidden />
                  Versão nº {scheduled.number} agendada para {formatDateTime(scheduled.liveFrom)}
                </p>
                <p className="text-muted-foreground">
                  Enquanto houver uma publicação agendada não é possível publicar outra. Cancele-a
                  para publicar agora (as alterações dela continuam salvas).
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void cancelSchedule()}
                >
                  <X aria-hidden="true" />
                  Cancelar agendamento
                </Button>
              </div>
            ) : null}
            <section className="space-y-2">
              <h3 className="text-sm font-medium text-foreground">O que muda</h3>
              {overview.latest === null ? (
                <p className="text-sm text-muted-foreground">
                  Primeira publicação: todo o conteúdo do site.
                </p>
              ) : nothing ? (
                <p className="text-sm text-muted-foreground">
                  Nada por publicar: o conteúdo é igual ao da versão nº {overview.latest.number}.
                </p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Desde a versão nº {overview.latest.number} (
                    {formatDateTime(overview.latest.publishedAt)}):
                  </p>
                  <ul className="flex flex-wrap gap-2">
                    {overview.pendingChanges.map((key) => (
                      <li key={key}>
                        <Link
                          {...changeLocation(key)}
                          onClick={onClose}
                          className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-sm text-foreground hover:bg-accent"
                        >
                          {changeLabels[key]}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            {overview.pendingMedia > 0 ? (
              <p className="rounded-xl bg-azul/5 px-3 py-2 text-sm text-foreground">
                {overview.pendingMedia === 1
                  ? "1 imagem nova vai ser copiada para o espaço público do site."
                  : `${overview.pendingMedia} imagens novas vão ser copiadas para o espaço público do site.`}
              </p>
            ) : null}

            <section className="space-y-2">
              <h3 className="text-sm font-medium text-foreground">Verificação</h3>
              {overview.issues.length === 0 ? (
                <p className="text-sm text-cacto">Tudo pronto para publicar.</p>
              ) : (
                <>
                  {errors.length > 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Corrija os itens sinalizados antes de publicar. Os avisos não impedem.
                    </p>
                  ) : null}
                  <SiteIssues issues={overview.issues} onNavigate={onClose} />
                </>
              )}
            </section>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-foreground">Quando</legend>
              <RadioGroup
                value={when}
                onValueChange={(value) => setWhen(value as "now" | "later")}
                className="gap-2"
                disabled={busy || scheduled !== null}
              >
                <div className="flex min-h-9 items-center gap-2">
                  <RadioGroupItem value="now" id="publish-now" />
                  <Label htmlFor="publish-now" className="font-normal">
                    Agora
                  </Label>
                </div>
                <div className="flex min-h-9 items-center gap-2">
                  <RadioGroupItem value="later" id="publish-later" />
                  <Label htmlFor="publish-later" className="font-normal">
                    Agendar para uma data e hora
                  </Label>
                </div>
              </RadioGroup>
              {when === "later" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="publish-at">
                    Entra no ar em{browserZone() ? ` (horário de ${browserZone()})` : ""}
                  </Label>
                  <Input
                    id="publish-at"
                    type="datetime-local"
                    value={liveFrom}
                    min={localInput(new Date(Date.now() + 5 * 60_000))}
                    onChange={(event) => setLiveFrom(event.target.value)}
                    aria-invalid={whenError ? true : undefined}
                    disabled={busy}
                    className="w-full sm:w-64"
                  />
                  {inLisbon(liveFrom) ? (
                    <p className="text-xs text-muted-foreground">Em Lisboa: {inLisbon(liveFrom)}</p>
                  ) : null}
                  {whenError ? (
                    <p className="text-xs text-destructive">{whenError}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      O site continua com a versão atual até lá. O conteúdo fica congelado agora: o
                      que editar depois vai na publicação seguinte.
                    </p>
                  )}
                </div>
              ) : null}
            </fieldset>

            <TextAreaField
              id="release-note"
              label="Nota da versão"
              value={note}
              onValueChange={setNote}
              maxLength={300}
              rows={2}
              disabled={busy}
            />
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="button" disabled={blocked || busy} onClick={() => void publish()}>
            <Rocket aria-hidden />
            {busy ? "Publicando…" : when === "later" ? "Agendar" : "Publicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
