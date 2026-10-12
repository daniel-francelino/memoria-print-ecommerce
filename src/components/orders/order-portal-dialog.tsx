import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, ExternalLink, Link2, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { IconButton } from "@/components/admin/icon-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/format";
import {
  createOrderPortalLink,
  getOrderPortalLink,
  revokeOrderPortalLink,
  setOrderPortalPrices,
} from "@/lib/orders/portal.functions";
import { portalUrlOf } from "@/lib/orders/portal-types";

type Outcome = { ok: true } | { ok: false; message: string };

/** The link that lets the customer follow an order: create, copy, preview, replace or revoke. */
export function OrderPortalDialog({
  orderId,
  open,
  onOpenChange,
}: {
  orderId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const key = ["order-portal-link", orderId];
  const [busy, setBusy] = useState(false);
  const [showPrices, setShowPrices] = useState(true);

  const query = useQuery({
    queryKey: key,
    queryFn: () => getOrderPortalLink({ data: { orderId } }),
    enabled: open,
    staleTime: 0,
  });
  const link = query.data?.ok ? query.data.link : null;
  const loadError = query.data && !query.data.ok ? query.data.message : null;
  const url = link ? portalUrlOf(window.location.origin, link.token) : "";

  async function run(action: () => Promise<Outcome>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(success);
      await queryClient.invalidateQueries({ queryKey: key });
    } catch {
      toast.error("Não foi possível concluir. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
            Compartilhar com o cliente
          </DialogTitle>
          <DialogDescription>
            Quem tem o link acompanha o andamento, os itens e a entrega, sem entrar no sistema.
            Custos, notas internas e contatos nunca aparecem.
          </DialogDescription>
        </DialogHeader>

        {query.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : loadError ? (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        ) : link ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="portal-url">Link da encomenda</Label>
              <div className="flex gap-2">
                <Input
                  id="portal-url"
                  readOnly
                  value={url}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button type="button" variant="outline" onClick={() => void copy()}>
                  <Copy aria-hidden="true" />
                  Copiar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {link.lastAccessedAt
                  ? `Última visita: ${formatDateTime(link.lastAccessedAt)}.`
                  : "O cliente ainda não abriu o link."}
              </p>
            </div>

            <div className="flex min-h-11 items-center gap-2">
              <Switch
                id="portal-prices"
                checked={link.showPrices}
                disabled={busy}
                onCheckedChange={(next) =>
                  void run(
                    () => setOrderPortalPrices({ data: { orderId, showPrices: next } }),
                    next ? "Valores visíveis para o cliente." : "Valores ocultos para o cliente.",
                  )
                }
              />
              <Label htmlFor="portal-prices">Mostrar valores ao cliente</Label>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Esta encomenda ainda não tem link para o cliente.
            </p>
            <div className="flex min-h-11 items-center gap-2">
              <Switch
                id="portal-new-prices"
                checked={showPrices}
                disabled={busy}
                onCheckedChange={setShowPrices}
              />
              <Label htmlFor="portal-new-prices">Mostrar valores ao cliente</Label>
            </div>
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            {link ? (
              <Button asChild variant="outline">
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden="true" />
                  Abrir como o cliente vê
                </a>
              </Button>
            ) : null}
          </div>
          {link ? (
            <div className="flex items-center justify-end gap-1">
              <IconButton
                label="Gerar novo link"
                icon={RefreshCw}
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => createOrderPortalLink({ data: { orderId, showPrices: link.showPrices } }),
                    "Novo link criado. O anterior deixou de funcionar.",
                  )
                }
              />
              <IconButton
                label="Revogar link"
                icon={Trash2}
                variant="outline"
                destructive
                disabled={busy}
                onClick={() =>
                  void run(() => revokeOrderPortalLink({ data: { orderId } }), "Link revogado.")
                }
              />
            </div>
          ) : !query.isLoading && !loadError ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  () => createOrderPortalLink({ data: { orderId, showPrices } }),
                  "Link criado.",
                )
              }
            >
              <Link2 aria-hidden="true" />
              {busy ? "Criando…" : "Criar link"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
