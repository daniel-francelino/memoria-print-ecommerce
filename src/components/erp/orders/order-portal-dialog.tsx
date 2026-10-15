import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { IconButton } from "@/components/shared/admin/icon-button";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { Switch } from "@/components/shared/ui/switch";
import { formatDateTime } from "@/lib/shared/format";
import {
  createOrderPortalLink,
  getOrderPortalLink,
  revokeOrderPortalLink,
  setOrderPortalPassword,
  setOrderPortalPrices,
} from "@/lib/erp/orders/portal.functions";
import { portalUrlOf } from "@/lib/erp/orders/portal-types";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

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
  // The password being typed, when the team chooses it instead of generating one.
  const [passwordDraft, setPasswordDraft] = useState<string | null>(null);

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

  /** The message to send the customer: the link and the password, written for WhatsApp or e-mail. */
  async function copyMessage() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(
        `Acompanhe o seu pedido pelo link: ${url}
Senha: ${link.password}`,
      );
      toast.success("Link e senha copiados.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  async function copyPassword() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.password);
      toast.success("Senha copiada.");
    } catch {
      toast.error("Não foi possível copiar. Selecione a senha e copie manualmente.");
    }
  }

  async function savePassword(next: string | undefined) {
    await run(
      async () => {
        const result = await setOrderPortalPassword({
          data: { orderId, ...(next ? { password: next } : {}) },
        });
        if (result.ok) setPasswordDraft(null);
        return result;
      },
      next
        ? "Senha alterada. Quem estava com a página aberta precisa digitar a nova."
        : "Nova senha gerada. Quem estava com a página aberta precisa digitar a nova.",
    );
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
            O cliente abre o pedido com o link e a senha, sem entrar no sistema, e acompanha o
            andamento, conversa e decide por lá. Custos, notas internas e contatos nunca aparecem.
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

            <div className="space-y-1.5">
              <Label htmlFor="portal-password" className="flex items-center gap-1.5">
                <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                Senha de acesso
              </Label>
              {passwordDraft === null ? (
                <div className="flex items-center gap-2">
                  <code
                    id="portal-password"
                    className="flex-1 rounded-md border border-border bg-muted px-3 py-2 text-lg tracking-[0.25em] text-foreground"
                  >
                    {link.password}
                  </code>
                  <IconButton
                    label="Copiar senha"
                    icon={Copy}
                    variant="outline"
                    onClick={() => void copyPassword()}
                  />
                  <IconButton
                    label="Escolher outra senha"
                    icon={Pencil}
                    variant="outline"
                    disabled={busy}
                    onClick={() => setPasswordDraft("")}
                  />
                  <IconButton
                    label="Gerar nova senha"
                    icon={RefreshCw}
                    variant="outline"
                    disabled={busy}
                    onClick={() => void savePassword(undefined)}
                  />
                </div>
              ) : (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void savePassword(passwordDraft.trim() || undefined);
                  }}
                >
                  <Input
                    id="portal-password"
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="characters"
                    maxLength={40}
                    placeholder="De 6 a 32 letras ou números"
                    value={passwordDraft}
                    disabled={busy}
                    onChange={(event) => setPasswordDraft(event.target.value)}
                  />
                  <IconButton
                    label="Salvar senha"
                    icon={Check}
                    variant="outline"
                    disabled={busy || passwordDraft.trim().length < 6}
                    onClick={() => void savePassword(passwordDraft.trim())}
                  />
                  <IconButton
                    label="Cancelar"
                    icon={X}
                    variant="outline"
                    disabled={busy}
                    onClick={() => setPasswordDraft(null)}
                  />
                </form>
              )}
              <p className="text-xs text-muted-foreground">
                O cliente digita a senha uma vez para abrir o pedido. Mande junto com o link e mude
                quando quiser: quem estava com a página aberta precisa digitar a nova.
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => void copyMessage()}>
                <Copy aria-hidden="true" />
                Copiar link e senha
              </Button>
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
