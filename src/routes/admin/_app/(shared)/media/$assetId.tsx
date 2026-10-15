import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Archive, ArchiveRestore, CalendarClock, Download, ExternalLink, FileType, HardDrive, Layers, Link2, type LucideIcon, Ruler, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { ShareDialog, type ShareDialogState } from "@/components/shared/media/share-dialog";
import { SharedBadge } from "@/components/shared/media/shared-badge";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/shared/ui/tooltip";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { SHARE_TARGETS_KEY, useShareTargets } from "@/hooks/shared/media/use-share-targets";
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatBytes } from "@/lib/shared/media/limits";
import { deleteMedia, getMedia, setMediaStatus, updateMedia } from "@/lib/shared/media/media.functions";
import { updateMediaSchema } from "@/lib/shared/media/schemas";
import {
  isDocumentVersion,
  mediaStatusLabels,
  usageKindLabels,
  type MediaDetail,
  MediaStatus,
  UsageKind,
} from "@/lib/shared/media/types";
import { formatDateTime } from "@/lib/shared/format";
import { ShareKind } from "@/lib/shared/media/sharing-types";
import { ActiveStatus } from "@/lib/erp/catalog/types";

export const Route = createFileRoute("/admin/_app/(shared)/media/$assetId")({
  head: adminHead("Arquivo"),
  beforeLoad: ({ context }) => requireAction(context, "media.view"),
  loader: ({ params }) => getMedia({ data: { id: params.assetId } }),
  pendingComponent: () => <PageSkeleton />,
  component: MediaDetailPage,
});

function MediaDetailPage() {
  const result = Route.useLoaderData();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const { find } = useShareTargets();
  const [sharing, setSharing] = useState<ShareDialogState>(null);

  if (!result.ok) {
    return (
      <EmptyState
        title="Arquivo indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/media">Voltar à biblioteca</Link>
          </Button>
        }
      />
    );
  }

  const { item, versions, usages, originalUrl } = result;
  const version = item.version;
  const shared = find(ShareKind.Asset, item.id);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">
      <PageHeader
        title={item.title}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Mídia", to: "/admin/media" },
          { label: item.title },
        ]}
        actions={
          <>
            {item.status === MediaStatus.Active ? (
              <ActiveStatusBadge status={ActiveStatus.Active} label={mediaStatusLabels.active} />
            ) : (
              <Badge variant="outline" className="gap-1.5">
                {item.status === MediaStatus.Archived ? (
                  <Archive className="size-3" aria-hidden="true" />
                ) : null}
                {mediaStatusLabels[item.status]}
              </Badge>
            )}
            {shared ? <SharedBadge expiresAt={shared.expiresAt} /> : null}
            {can(auth, "media.share") && item.status === MediaStatus.Active ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setSharing({
                    mode: "create",
                    kind: ShareKind.Asset,
                    id: item.id,
                    name: item.title,
                  })
                }
              >
                <Link2 aria-hidden /> Compartilhar
              </Button>
            ) : null}
            {originalUrl ? (
              <Button asChild variant="outline" size="sm">
                <a href={originalUrl} download>
                  <Download aria-hidden /> Baixar original
                </a>
              </Button>
            ) : null}
            <StatusPanel item={item} used={usages.length > 0} />
          </>
        }
      />

      <div className="grid gap-6 md:grid-cols-[1fr_20rem]">
        {isDocumentVersion(version) ? (
          <DocumentPreview url={version?.displayUrl ?? null} title={item.title} />
        ) : (
          <MediaThumb
            url={version?.displayUrl}
            alt={item.title}
            fit="contain"
            className="min-h-64 w-full rounded-2xl border border-border"
          />
        )}

        <div className="space-y-6">
          <MetadataForm item={item} />

          {version ? (
            <dl className="space-y-1 rounded-2xl border border-border bg-card p-4 text-sm">
              <Row icon={FileType} label="Tipo" value={version.mime} />
              {version.width && version.height ? (
                <Row
                  icon={Ruler}
                  label="Dimensões"
                  value={`${version.width} × ${version.height} px`}
                />
              ) : null}
              <Row icon={HardDrive} label="Tamanho" value={formatBytes(version.sizeBytes)} />
              <Row
                icon={CalendarClock}
                label="Enviado em"
                value={formatDateTime(version.createdAt)}
              />
              <Row icon={Layers} label="Versões" value={String(versions.length)} />
            </dl>
          ) : null}
        </div>
      </div>

      <UsagePanel usages={usages} />

      <ShareDialog
        state={sharing}
        onClose={() => setSharing(null)}
        onChanged={() => queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY })}
      />
    </div>
  );
}

/** A PDF: shown in place when the browser can, with a link to open it in its own tab. */
function DocumentPreview({ url, title }: { url: string | null; title: string }) {
  if (!url) {
    return (
      <MediaThumb
        url={null}
        alt={title}
        document
        className="min-h-64 w-full rounded-2xl border border-border"
      />
    );
  }
  return (
    <div className="space-y-2">
      <iframe
        src={url}
        title={`Pré-visualização de ${title}`}
        className="h-[70vh] w-full rounded-2xl border border-border bg-muted"
      />
      <Button asChild variant="outline" size="sm">
        <a href={url} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden /> Abrir PDF noutro separador
        </a>
      </Button>
    </div>
  );
}

function Row({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {label}
      </dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

function MetadataForm({ item }: { item: MediaDetail["item"] }) {
  const auth = useAuth();
  const router = useRouter();
  const form = useFormSubmit();
  const canUpdate = can(auth, "media.update");
  const [title, setTitle] = useState(item.title);
  const [tags, setTags] = useState(item.tags.join(", "));

  const dirty = title.trim() !== item.title || tags.trim() !== item.tags.join(", ");
  useUnsavedChanges(dirty);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      updateMediaSchema,
      {
        id: item.id,
        title,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      },
      (data) => updateMedia({ data }),
      async () => {
        toast.success("Arquivo salvo.");
        await router.invalidate();
      },
    );
  }

  return (
    <form
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className="space-y-3 rounded-2xl border border-border bg-card p-4"
    >
      <Field
        id="media-title"
        label="Título"
        required
        error={form.errors["title"]}
        value={title}
        disabled={!canUpdate || form.busy}
        maxLength={120}
        onChange={(event) => setTitle(event.target.value)}
      />
      <Field
        id="media-tags"
        label="Etiquetas"
        hint="Separadas por vírgulas (até 10)."
        error={form.errors["tags"]}
        value={tags}
        disabled={!canUpdate || form.busy}
        onChange={(event) => setTags(event.target.value)}
      />
      <FormError message={form.error} />
      {canUpdate ? (
        <Button type="submit" disabled={form.busy || !dirty}>
          {form.busy ? "Salvando…" : "Salvar"}
        </Button>
      ) : null}
    </form>
  );
}

const usageClass =
  "flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent";

function UsageLink({ usage }: { usage: MediaDetail["usages"][number] }) {
  const content = (
    <>
      <span className="text-foreground">{usage.label}</span>
      <span className="text-muted-foreground">{usageKindLabels[usage.kind]}</span>
    </>
  );

  if (usage.kind === UsageKind.Product) {
    return (
      <Link
        to="/admin/products/$productId"
        params={{ productId: usage.refId }}
        className={usageClass}
      >
        {content}
      </Link>
    );
  }
  if (usage.kind === UsageKind.Collection) {
    return (
      <Link
        to="/admin/collections/$collectionId"
        params={{ collectionId: usage.refId }}
        className={usageClass}
      >
        {content}
      </Link>
    );
  }
  return (
    <Link
      to="/admin/variants/$variantId"
      params={{ variantId: usage.refId }}
      className={usageClass}
    >
      {content}
    </Link>
  );
}

function UsagePanel({ usages }: { usages: MediaDetail["usages"] }) {
  return (
    <section aria-labelledby="media-usage" className="space-y-3">
      <h2 id="media-usage" className="flex items-center gap-2 font-display text-xl text-foreground">
<Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
Usado em
</h2>
      {usages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Este arquivo não tem utilizações visíveis para o seu perfil.
        </p>
      ) : (
        <ul className="space-y-2">
          {usages.map((usage) => (
            <li key={`${usage.kind}-${usage.refId}`}>
              <UsageLink usage={usage} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StatusPanel({ item, used }: { item: MediaDetail["item"]; used: boolean }) {
  const auth = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);

  if (!can(auth, "media.delete")) return null;
  const archived = item.status === MediaStatus.Archived;

  async function toggleArchive() {
    setBusy(true);
    const res = await setMediaStatus({
      data: { id: item.id, status: archived ? MediaStatus.Active : MediaStatus.Archived },
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(archived ? "Arquivo reativado." : "Arquivo arquivado.");
    await router.invalidate();
    return true;
  }

  async function remove() {
    setBusy(true);
    const res = await deleteMedia({ data: { id: item.id } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(`Arquivo «${item.title}» excluído.`);
    await router.navigate({ to: "/admin/media" });
    return true;
  }

  return (
    <>
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={archived ? "Reativar arquivo" : "Arquivar arquivo"}
              disabled={busy}
              onClick={() => setConfirm("archive")}
            >
              {archived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{archived ? "Reativar arquivo" : "Arquivar arquivo"}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Excluir arquivo"
              disabled={busy || used}
              onClick={() => setConfirm("delete")}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{used ? "O arquivo está sendo usado" : "Excluir arquivo"}</TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <ConfirmDialog
        open={confirm === "archive"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive={!archived}
        busy={busy}
        title={archived ? "Reativar arquivo?" : "Arquivar arquivo?"}
        description={
          <p>
            {archived
              ? `«${item.title}» volta a aparecer ao escolher imagens.`
              : `«${item.title}» deixa de aparecer ao escolher imagens. Onde já é usado, mantém-se.`}
          </p>
        }
        confirmLabel={archived ? "Reativar" : "Arquivar"}
        onConfirm={toggleArchive}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Excluir arquivo?"
        description={
          <p>
            «{item.title}» e todas as suas versões serão excluídos do armazenamento de forma
            definitiva. Esta ação não pode ser desfeita.
          </p>
        }
        confirmLabel="Excluir arquivo"
        onConfirm={remove}
      />
    </>
  );
}
