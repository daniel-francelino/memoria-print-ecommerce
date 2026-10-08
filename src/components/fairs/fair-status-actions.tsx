import { useRouter } from "@tanstack/react-router";
import {
  Archive,
  ArchiveRestore,
  Ban,
  CalendarCheck,
  CircleCheck,
  CircleX,
  Copy,
  Send,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { RecordActions } from "@/components/admin/record-actions";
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
import { Textarea } from "@/components/ui/textarea";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import {
  archiveFair,
  deleteFair,
  duplicateFair,
  setFairStatus,
  unarchiveFair,
} from "@/lib/fairs/fairs.functions";
import { duplicateSchema } from "@/lib/fairs/schemas";
import type { FairDetail } from "@/lib/fairs/types";
import { FairStatus } from "@/lib/fairs/types";

/**
 * Header buttons of a fair: move it along (applied, confirmed, held), refuse or cancel it (with a
 * reason), duplicate the edition, archive it or delete the draft.
 */
export function FairStatusActions({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const [cancelling, setCancelling] = useState<"cancelled" | "rejected" | null>(null);
  const [reason, setReason] = useState("");
  const [duplicating, setDuplicating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edition, setEdition] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");

  const canUpdate = can(auth, "fairs.update");
  const canDelete = can(auth, "fairs.delete");
  const open = fair.status === FairStatus.Evaluating || fair.status === FairStatus.Applied;
  const finished =
    fair.status === FairStatus.Held ||
    fair.status === FairStatus.Cancelled ||
    fair.status === FairStatus.Rejected;

  const change = (status: "applied" | "confirmed" | "held") =>
    action.run(() => setFairStatus({ data: { id: fair.id, status, version: fair.version } }), {
      success: "Estado atualizado.",
      after: () => router.invalidate(),
    });

  const ask = (kind: "cancelled" | "rejected") => {
    setReason("");
    setError(null);
    setCancelling(kind);
    return Promise.resolve(true);
  };

  async function confirmClosing() {
    if (cancelling === "cancelled" && !reason.trim()) {
      setError("Indique o motivo.");
      return;
    }
    const ok = await action.run(
      () =>
        setFairStatus({
          data: {
            id: fair.id,
            status: cancelling ?? FairStatus.Cancelled,
            ...(reason.trim() ? { reason } : {}),
            version: fair.version,
          },
        }),
      { success: "Estado atualizado.", after: () => router.invalidate() },
    );
    if (ok) setCancelling(null);
  }

  async function submitDuplicate() {
    setError(null);
    const parsed = duplicateSchema.safeParse({
      id: fair.id,
      edition,
      startsOn: starts,
      endsOn: ends,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Indique as novas datas.");
      return;
    }
    const result = await duplicateFair({ data: parsed.data });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Edição criada como rascunho.");
    setDuplicating(false);
    await router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: result.id } });
  }

  return (
    <>
      <RecordActions
        busy={action.busy}
        actions={[
          {
            label: "Candidatura enviada",
            icon: Send,
            show: canUpdate && fair.status === FairStatus.Evaluating,
            run: () => change(FairStatus.Applied),
          },
          {
            label: "Confirmar participação",
            icon: CircleCheck,
            show: canUpdate && open,
            run: () => change(FairStatus.Confirmed),
          },
          {
            label: "Marcar como realizada",
            icon: CalendarCheck,
            show: canUpdate && fair.status === FairStatus.Confirmed,
            run: () => change(FairStatus.Held),
          },
          {
            label: "Candidatura recusada",
            icon: CircleX,
            show: canUpdate && open,
            run: () => ask(FairStatus.Rejected),
          },
          {
            label: "Cancelar participação",
            icon: Ban,
            show: canDelete && (open || fair.status === FairStatus.Confirmed),
            run: () => ask(FairStatus.Cancelled),
          },
          {
            label: "Duplicar edição",
            icon: Copy,
            show: can(auth, "fairs.create"),
            run: () => {
              setEdition("");
              setStarts("");
              setEnds("");
              setError(null);
              setDuplicating(true);
              return Promise.resolve(true);
            },
          },
          {
            label: fair.archived ? "Repor feira" : "Arquivar feira",
            icon: fair.archived ? ArchiveRestore : Archive,
            show: canDelete && finished,
            run: () =>
              action.run(
                () =>
                  fair.archived
                    ? unarchiveFair({ data: { id: fair.id } })
                    : archiveFair({ data: { id: fair.id } }),
                {
                  success: fair.archived ? "Feira reposta." : "Feira arquivada.",
                  after: () => router.invalidate(),
                },
              ),
          },
          {
            label: "Eliminar rascunho",
            icon: Trash2,
            show: canDelete && fair.status === FairStatus.Evaluating,
            confirm: {
              title: "Eliminar rascunho?",
              description: (
                <p>
                  A edição «{fair.name}» é eliminada definitivamente. Só é possível sem vendas,
                  encomendas, despesas nem movimentos.
                </p>
              ),
              confirmLabel: "Eliminar",
              destructive: true,
            },
            run: () =>
              action.run(() => deleteFair({ data: { id: fair.id } }), {
                success: "Rascunho eliminado.",
                after: () => router.navigate({ to: "/admin/fairs" }),
              }),
          },
        ]}
      />

      <Dialog
        open={cancelling !== null}
        onOpenChange={(next) => !action.busy && !next && setCancelling(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {cancelling === "rejected" ? "Candidatura recusada" : "Cancelar participação"}
            </DialogTitle>
            <DialogDescription>
              {cancelling === "cancelled"
                ? "As reservas de stock não usadas são libertadas. Vendas e despesas já registadas não se alteram: uma taxa paga continua registada e não se presume reembolso."
                : "O estado fica registado com o motivo."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="fair-reason">
              Motivo{cancelling === "rejected" ? " (opcional)" : ""}
            </Label>
            <Textarea
              id="fair-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => setCancelling(null)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={action.busy}
              onClick={() => void confirmClosing()}
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={duplicating} onOpenChange={setDuplicating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Duplicar edição</DialogTitle>
            <DialogDescription>
              Copia condições, checklist, custos previstos e lista de artigos como rascunho. Não
              copia vendas, reservas, movimentos nem despesas.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="dup-edition">Edição</Label>
              <Input
                id="dup-edition"
                value={edition}
                onChange={(event) => setEdition(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dup-start">Início</Label>
              <Input
                id="dup-start"
                type="date"
                value={starts}
                onChange={(event) => setStarts(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dup-end">Fim</Label>
              <Input
                id="dup-end"
                type="date"
                value={ends}
                onChange={(event) => setEnds(event.target.value)}
              />
            </div>
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDuplicating(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void submitDuplicate()}>
              Duplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
