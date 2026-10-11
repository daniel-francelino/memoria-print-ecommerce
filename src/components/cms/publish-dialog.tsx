import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, CalendarClock, Rocket } from "lucide-react";
import { useState } from "react";

import { FormError } from "@/components/admin/auth-shell";
import { TextAreaField } from "@/components/admin/form-fields";
import { FormSkeleton } from "@/components/admin/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDateTime } from "@/lib/format";
import { cancelScheduledRelease, getSiteOverview, publishSite } from "@/lib/site/site.functions";
import { changeLabels } from "@/lib/site/types";

import { SiteIssues } from "./site-issues";

/** «Publicar…» button: only for people who may publish; opens the review before publishing. */
export function PublishButton() {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  if (!can(auth, "site.publish")) return null;

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Rocket aria-hidden />
        Publicar…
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

/**
 * Never publishes blindly: loads the working copy's state when opened, lists what blocks
 * (errors) and what to look at (warnings), the changes since the last release and an optional
 * note. Publishing sends back the hash of what was reviewed.
 */
function PublishDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [liveFrom, setLiveFrom] = useState(() =>
    localInput(new Date(Date.now() + 24 * 60 * 60_000)),
  );
  const [whenError, setWhenError] = useState<string | null>(null);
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
  const blocked = !overview || errors.length > 0 || nothing || isFetching || scheduled !== null;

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
            : `Versão nº ${result.number} publicada.`,
        after: () => router.invalidate(),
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
            podem ser restauradas.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <FormSkeleton fields={3} />
        ) : !data?.ok ? (
          <FormError message={data?.message ?? "Não foi possível verificar o conteúdo."} />
        ) : overview ? (
          <div className="space-y-5">
            {scheduled ? (
              <div className="space-y-2 rounded-xl border border-amarelo bg-card px-3 py-3 text-sm">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <CalendarClock className="size-4 text-argila" aria-hidden />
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
                <p className="text-sm text-muted-foreground">
                  Desde a versão nº {overview.latest.number} (
                  {formatDateTime(overview.latest.publishedAt)}):{" "}
                  <span className="text-foreground">
                    {overview.pendingChanges.map((key) => changeLabels[key]).join(", ")}
                  </span>
                  .
                </p>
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
                  <Label htmlFor="publish-at">Entra no ar em</Label>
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
              label="Nota da versão (opcional)"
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
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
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
