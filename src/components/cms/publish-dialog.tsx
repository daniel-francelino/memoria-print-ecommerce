import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Rocket } from "lucide-react";
import { useState } from "react";

import { FormError } from "@/components/admin/auth-shell";
import { TextAreaField } from "@/components/admin/form-fields";
import { FormSkeleton } from "@/components/admin/skeletons";
import { Button } from "@/components/ui/button";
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
import { getSiteOverview, publishSite } from "@/lib/site/site.functions";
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

/**
 * Never publishes blindly: loads the working copy's state when opened, lists what blocks
 * (errors) and what to look at (warnings), the changes since the last release and an optional
 * note. Publishing sends back the hash of what was reviewed.
 */
function PublishDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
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
  const blocked = !overview || errors.length > 0 || nothing || isFetching;

  async function publish() {
    if (!overview) return;
    const done = await run(
      () =>
        publishSite({
          data: { draftHash: overview.draftHash, note: note.trim() || undefined },
        }),
      {
        success: (result) => `Versão nº ${result.number} publicada.`,
        after: () => router.invalidate(),
      },
    );
    if (done) onClose();
    else void refetch();
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Publicar o site</DialogTitle>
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
            Cancelar
          </Button>
          <Button type="button" disabled={blocked || busy} onClick={() => void publish()}>
            <Rocket aria-hidden />
            {busy ? "Publicando…" : "Publicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
