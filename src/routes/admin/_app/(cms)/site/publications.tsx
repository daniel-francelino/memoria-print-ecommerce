import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { CalendarClock, History, Rocket, Undo2, X } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { WhyDisabled } from "@/components/shared/admin/why-disabled";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime } from "@/lib/shared/format";
import {
  cancelScheduledRelease,
  getSiteOverview,
  listSiteReleases,
  revertSiteRelease,
} from "@/lib/cms/settings/site.functions";
import { changeLabels, type SiteRelease } from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";

const PAGE_SIZE = 20;

export const Route = createFileRoute("/admin/_app/(cms)/site/publications")({
  head: adminHead("Publicações do site"),
  validateSearch: (search: Record<string, unknown>): { page?: number | undefined } => {
    const page = Number(search["page"]);
    return Number.isInteger(page) && page > 1 ? { page } : {};
  },
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  component: PublicationsPage,
});

function PublicationsPage() {
  const { auth } = Route.useRouteContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canPublish = can(auth, "site.publish");
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const page = search.page ?? 1;
  const setPage = (next: number) =>
    void navigate({ search: { page: next > 1 ? next : undefined } });
  const [reverting, setReverting] = useState<SiteRelease | null>(null);
  const [note, setNote] = useState("");
  const { busy, run } = useServerAction();

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["site-releases", page],
    queryFn: () => listSiteReleases({ data: { page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  // What would be lost by restoring: asked only while the confirmation is open.
  const lost = useQuery({
    queryKey: ["site-restore-review"],
    queryFn: () => getSiteOverview(),
    enabled: reverting !== null,
    staleTime: 0,
    gcTime: 0,
  });
  const lostChanges = lost.data?.ok ? lost.data.overview.pendingChanges : null;

  // The release the site shows now (not necessarily the newest: one may be scheduled). The
  // scheduled one comes from the server, since it may be on another page than this one.
  const currentId = data?.ok ? data.rows.find((release) => release.isLive)?.id : undefined;
  const scheduledId = data?.ok ? (data.scheduledId ?? undefined) : undefined;

  async function cancelSchedule(release: SiteRelease) {
    await run(() => cancelScheduledRelease({ data: { releaseId: release.id } }), {
      success: `Agendamento da versão nº ${release.number} cancelado. As alterações continuam por publicar.`,
      after: async () => {
        await Promise.all([
          refetch(),
          router.invalidate(),
          queryClient.invalidateQueries({ queryKey: ["site-live-ids"] }),
        ]);
      },
    });
  }

  async function revert() {
    if (!reverting) return false;
    return run(
      () =>
        revertSiteRelease({
          data: { releaseId: reverting.id, note: note.trim() || undefined },
        }),
      {
        success: (result) =>
          `Versão nº ${reverting.number} restaurada como versão nº ${result.number}.`,
        after: async () => {
          setPage(1);
          await Promise.all([
            refetch(),
            router.invalidate(),
            queryClient.invalidateQueries({ queryKey: ["site-live-ids"] }),
          ]);
        },
      },
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Publicações"
        description="Histórico das versões publicadas do site. Restaurar uma versão a publica novamente, sem apagar o histórico."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Publicações" }]}
        actions={<PublishButton />}
      />

      {isLoading ? (
        <ListSkeleton rows={4} height="h-20" />
      ) : !data?.ok ? (
        <EmptyState
          title="Não foi possível carregar as publicações"
          description={data?.message ?? "Tente novamente."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : data.total === 0 ? (
        <EmptyState
          icon={Rocket}
          title="Ainda não há publicações"
          description="Quando o conteúdo estiver pronto, use «Publicar…» para criar a primeira versão."
        />
      ) : (
        <>
          <ul className="space-y-3" aria-busy={isFetching}>
            {data.rows.map((release) => {
              const current = release.id === currentId;
              return (
                <SectionCard
                  padding="sm"
                  as="li"
                  className="flex flex-wrap items-start justify-between gap-3"
                  key={release.id}
                >
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-medium text-foreground">Versão nº {release.number}</h2>
                      {current ? (
                        <span className="rounded-full bg-cacto px-2 py-0.5 text-xs text-primary-foreground">
                          No ar
                        </span>
                      ) : null}
                      {release.id === scheduledId ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amarelo px-2 py-0.5 text-xs text-tinta">
                          <CalendarClock className="size-3" aria-hidden />
                          Agendada para {formatDateTime(release.liveFrom)}
                        </span>
                      ) : null}
                      {release.cancelledAt ? (
                        <span className="rounded-full bg-areia-escura px-2 py-0.5 text-xs text-foreground">
                          Agendamento cancelado
                        </span>
                      ) : null}
                      {release.sourceNumber !== null ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-areia-escura px-2 py-0.5 text-xs text-foreground">
                          <History className="size-3" aria-hidden />
                          Restauração da nº {release.sourceNumber}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(release.publishedAt)}
                      {release.publishedByName ? ` · ${release.publishedByName}` : ""}
                    </p>
                    {release.changed.length > 0 ? (
                      <p className="text-sm text-foreground">
                        Mudou: {release.changed.map((key) => changeLabels[key]).join(", ")}
                      </p>
                    ) : null}
                    {release.note ? (
                      <p className="text-sm text-muted-foreground">«{release.note}»</p>
                    ) : null}
                  </div>
                  {canPublish && release.id === scheduledId ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void cancelSchedule(release)}
                    >
                      <X aria-hidden />
                      Cancelar agendamento
                    </Button>
                  ) : canPublish && !current ? (
                    <WhyDisabled
                      reason={
                        scheduledId ? "Cancele a versão agendada para poder restaurar." : null
                      }
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy || Boolean(scheduledId)}
                        onClick={() => {
                          setNote("");
                          setReverting(release);
                        }}
                      >
                        <Undo2 aria-hidden />
                        Restaurar esta versão
                      </Button>
                    </WhyDisabled>
                  ) : null}
                </SectionCard>
              );
            })}
          </ul>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={data.total}
            onPageChange={setPage}
            disabled={isFetching}
          />
        </>
      )}

      <ConfirmDialog
        open={reverting !== null}
        onOpenChange={(open) => !open && setReverting(null)}
        title={`Restaurar a versão nº ${reverting?.number ?? ""}?`}
        description={
          <div className="space-y-4">
            <p>
              O conteúdo desta versão é publicado novamente, como uma nova versão, e as
              configurações voltam a ele. As alterações salvas e ainda não publicadas serão
              perdidas.
            </p>
            {lost.isLoading ? (
              <Skeleton
                role="status"
                aria-label="Verificando o que seria perdido"
                className="h-9 w-full rounded-xl"
              />
            ) : lostChanges && lostChanges.length > 0 ? (
              <p className="rounded-xl bg-areia-escura px-3 py-2 text-sm text-foreground">
                Seriam perdidas as alterações em:{" "}
                {lostChanges.map((key) => changeLabels[key]).join(", ")}.
              </p>
            ) : lostChanges ? (
              <p className="text-sm text-muted-foreground">
                Não há alterações salvas por publicar: nada se perde.
              </p>
            ) : null}
            <TextAreaField
              id="revert-note"
              label="Nota"
              value={note}
              onValueChange={setNote}
              maxLength={300}
              rows={2}
              disabled={busy}
            />
          </div>
        }
        confirmLabel="Restaurar versão"
        busy={busy}
        onConfirm={revert}
      />
    </div>
  );
}
