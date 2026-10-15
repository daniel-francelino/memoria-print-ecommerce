import { useMutation, useQuery } from "@tanstack/react-query";
import { HardDrive, ScanSearch } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QUOTA_ALERT_RATIO, QUOTA_WARN_RATIO, formatBytes } from "@/lib/shared/media/limits";
import { auditStorage, getStorageUsage } from "@/lib/shared/media/media.functions";
import type { StorageAudit } from "@/lib/shared/media/types";

/** Query key to refresh after an upload or a deletion. */
export const STORAGE_USAGE_KEY = ["media-storage"] as const;

/** Shows storage usage in a dialog so it stays available without taking space in the library. */
export function StorageMeter({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const auth = useAuth();
  const audit = useMutation({ mutationFn: () => auditStorage() });
  const query = useQuery({
    queryKey: STORAGE_USAGE_KEY,
    queryFn: () => getStorageUsage(),
    staleTime: 30_000,
    enabled: open,
  });

  const usage = query.data?.ok ? query.data.usage : null;
  const ratio = usage && usage.limitBytes > 0 ? Math.min(usage.usedBytes / usage.limitBytes, 1) : 0;
  const percent = Math.round(ratio * 100);
  const state = ratio >= QUOTA_ALERT_RATIO ? "alert" : ratio >= QUOTA_WARN_RATIO ? "warning" : "ok";
  const bar = { ok: "bg-cacto", warning: "bg-amarelo", alert: "bg-terracota" }[state];
  const note = {
    ok: null,
    warning: "A aproximar-se do limite.",
    alert: "Quase cheio: novos arquivos podem ser recusados.",
  }[state];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 heading-card">
            <HardDrive className="size-5 text-argila" aria-hidden="true" />
            Armazenamento
          </DialogTitle>
          <DialogDescription>
            Espaço ocupado pelos arquivos salvos na biblioteca de mídia.
          </DialogDescription>
        </DialogHeader>

        {query.isLoading ? (
          <div className="space-y-4 py-2" role="status" aria-label="Carregando armazenamento">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3 w-full rounded-full" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        ) : usage ? (
          <div className="space-y-4 rounded-xl border border-border bg-muted/40 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-2xl font-semibold text-foreground">
                {formatBytes(usage.usedBytes)}
              </span>
              <span className="text-sm text-muted-foreground">
                de {formatBytes(usage.limitBytes)} ({percent} %)
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Armazenamento usado"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-3 overflow-hidden rounded-full bg-areia-escura"
            >
              <div
                className={`h-full rounded-full transition-[width] ${bar}`}
                style={{ width: `${Math.max(percent, usage.usedBytes > 0 ? 1 : 0)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-foreground">
                {usage.files === 1 ? "1 arquivo" : `${usage.files} arquivos`}
              </span>
              {note ? <span className="text-muted-foreground">{note}</span> : null}
            </div>
            {usage.reservedBytes > 0 ? (
              <p className="text-xs text-muted-foreground">
                Mais {formatBytes(usage.reservedBytes)} reservados por uploads em andamento: contam
                para novos uploads, mas ainda não estão no bucket.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              {query.data && !query.data.ok
                ? query.data.message
                : "Não foi possível consultar o armazenamento."}
            </p>
            <Button
              variant="outline"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              Tentar novamente
            </Button>
          </div>
        )}

        {can(auth, "media.delete") ? (
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                Compara o que a biblioteca regista com o que o bucket tem, objeto a objeto.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={audit.isPending}
                onClick={() => audit.mutate()}
              >
                <ScanSearch aria-hidden="true" />
                {audit.isPending ? "Contando…" : "Verificar com o bucket"}
              </Button>
            </div>
            {audit.data?.ok ? (
              <AuditResult audit={audit.data.audit} />
            ) : audit.data ? (
              <p className="text-sm text-destructive" role="alert">
                {audit.data.message}
              </p>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
      <dt className="text-foreground">
        {label}
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </dt>
      <dd className="font-medium text-foreground">{value}</dd>
    </div>
  );
}

function AuditResult({ audit }: { audit: StorageAudit }) {
  const gap = audit.libraryBytes - audit.bucketBytes;
  return (
    <div className="space-y-2 text-sm">
      {audit.truncated ? (
        <p className="rounded-xl border border-border bg-accent p-3 text-foreground" role="note">
          O bucket tem muitos objetos: a listagem foi cortada e os totais são um mínimo.
        </p>
      ) : null}
      <dl className="divide-y divide-border">
        <Row
          label="O bucket tem"
          value={formatBytes(audit.bucketBytes)}
          hint={`${audit.bucketObjects} objetos, contados um a um`}
        />
        <Row
          label="A biblioteca regista"
          value={formatBytes(audit.libraryBytes)}
          hint="O valor da barra acima"
        />
        <Row
          label="Diferença"
          value={`${gap >= 0 ? "+" : "−"}${formatBytes(Math.abs(gap))}`}
          hint={gap > 0 ? "A biblioteca regista mais do que o bucket tem" : "O bucket tem mais"}
        />
        <Row
          label="Objetos que a biblioteca não conhece"
          value={`${audit.orphans.objects} (${formatBytes(audit.orphans.bytes)})`}
          hint="Restos de uploads falhados ou arquivos copiados à mão: ocupam espaço e não aparecem"
        />
        <Row
          label="Arquivos registrados sem objeto no bucket"
          value={`${audit.missing.files} (${formatBytes(audit.missing.bytes)})`}
          hint="Contam para o limite mas não existem: costumam ser arquivos por copiar do Supabase"
        />
        <Row label="Miniaturas ou cópias em falta" value={String(audit.missingCopies)} />
      </dl>
      <p className="text-xs text-muted-foreground">
        O painel da Cloudflare demora atualizando e arredonda, por isso pode diferir ligeiramente.
      </p>
    </div>
  );
}
