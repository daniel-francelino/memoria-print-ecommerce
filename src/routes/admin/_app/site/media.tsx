import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, ImageOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { ListSkeleton } from "@/components/admin/skeletons";
import { PublishButton } from "@/components/cms/publish-dialog";
import { MediaThumb } from "@/components/media/media-thumb";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { formatDateTime } from "@/lib/format";
import { listSiteMedia, revokeSiteMedia } from "@/lib/site/media.functions";
import type { SiteMediaItem } from "@/lib/site/types";

export const Route = createFileRoute("/admin/_app/site/media")({
  head: adminHead("Imagens do site"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  component: SiteMediaPage,
});

/** Where an image stands, in words. */
function statusOf(item: SiteMediaItem) {
  if (item.status === "pending")
    return { label: "Fica pública na próxima publicação", tone: "bg-amarelo/15 text-argila" };
  if (item.status === "revoked")
    return { label: "Retirada do espaço público", tone: "bg-areia-escura text-muted-foreground" };
  if (item.inLatest) return { label: "No site", tone: "bg-cacto text-primary-foreground" };
  if (item.inDraft)
    return { label: "Pública · na próxima publicação", tone: "bg-azul/10 text-azul" };
  return { label: "Pública · sem uso", tone: "bg-argila/15 text-argila" };
}

function SiteMediaPage() {
  const { auth } = Route.useRouteContext();
  const canRetire = can(auth, "media.publish");
  const { busy, run } = useServerAction();
  const [retiring, setRetiring] = useState<SiteMediaItem | null>(null);
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["site-media"],
    queryFn: () => listSiteMedia(),
  });

  const unused = data?.ok
    ? data.items.filter((item) => item.status === "active" && !item.inDraft && !item.inLatest)
    : [];

  async function retire(item: SiteMediaItem) {
    return run(() => revokeSiteMedia({ data: { versionId: item.versionId } }), {
      success: (result) => {
        if (result.warning) toast.warning(result.warning);
        return `«${item.title}» saiu do espaço público.`;
      },
      after: () => void refetch(),
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Imagens do site"
        description="Cópias para a web das imagens que o site usa. O original fica sempre na biblioteca, privado."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Imagens do site" }]}
        actions={<PublishButton />}
      />

      <div className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        As imagens escolhidas no site (vitrine, blocos, imagem de compartilhamento) só se tornam
        públicas ao publicar: o servidor copia as duas versões para a web (até 400 e 1600 px, sem
        dados de localização) para um espaço público separado, com um nome que muda sempre que a
        imagem muda. Uma imagem que não é mais usada pode ser retirada; quem já a baixou continua
        com ela.
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} height="h-20" />
      ) : !data?.ok ? (
        <EmptyState
          title="Não foi possível carregar as imagens"
          description={data?.message ?? "Tente novamente."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={ImageOff}
          title="O site ainda não usa imagens da biblioteca"
          description="Escolha imagens na vitrine, nos blocos das páginas ou no SEO."
        />
      ) : (
        <>
          {unused.length > 0 && canRetire ? (
            <p className="text-sm text-muted-foreground">
              {unused.length === 1
                ? "1 imagem pública já não é usada pelo site."
                : `${unused.length} imagens públicas já não são usadas pelo site.`}
            </p>
          ) : null}
          <ul className="space-y-3" aria-busy={isFetching}>
            {data.items.map((item) => {
              const status = statusOf(item);
              const retirable = item.status === "active" && !item.inDraft && !item.inLatest;
              return (
                <li
                  key={item.versionId}
                  className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <MediaThumb
                    url={item.status === "active" ? item.smallUrl : item.thumbUrl}
                    alt=""
                    className="size-16 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0 flex-1 basis-56 space-y-1">
                    <p className="truncate font-medium text-foreground">{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.width && item.height ? `${item.width} × ${item.height} px` : ""}
                      {item.publishedAt
                        ? ` · publicada em ${formatDateTime(item.publishedAt)}${item.publishedByName ? ` por ${item.publishedByName}` : ""}`
                        : ""}
                    </p>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs ${status.tone}`}
                    >
                      {status.label}
                    </span>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {item.status === "active" && item.smallUrl ? (
                      <Button asChild variant="ghost" size="sm">
                        <a href={item.smallUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink aria-hidden />
                          Endereço público
                        </a>
                      </Button>
                    ) : null}
                    {canRetire && retirable ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => setRetiring(item)}
                      >
                        <Trash2 aria-hidden />
                        Retirar
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <ConfirmDialog
        open={retiring !== null}
        onOpenChange={(open) => !open && setRetiring(null)}
        title={`Retirar «${retiring?.title ?? ""}» do espaço público?`}
        description="As cópias para a web são apagadas do espaço público. O original continua na biblioteca. Se uma versão antiga que a usava for restaurada, a imagem volta a ser copiada."
        confirmLabel="Retirar"
        destructive
        busy={busy}
        onConfirm={() => (retiring ? retire(retiring) : false)}
      />
    </div>
  );
}
