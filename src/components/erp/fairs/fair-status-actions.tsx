import { useRouter } from "@tanstack/react-router";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  CalendarCheck,
  CircleCheck,
  CircleX,
  Copy,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { RecordActions } from "@/components/shared/admin/record-actions";
import { TextAreaField, TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  archiveFair,
  deleteFair,
  duplicateFair,
  setFairStatus,
  unarchiveFair,
} from "@/lib/erp/fairs/fairs.functions";
import { duplicateSchema } from "@/lib/erp/fairs/schemas";
import type { FairDetail } from "@/lib/erp/fairs/types";
import { FairStatus } from "@/lib/erp/fairs/types";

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
  const [duplicateBusy, setDuplicateBusy] = useState(false);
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
    if (duplicateBusy) return;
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
    setDuplicateBusy(true);
    try {
      const result = await duplicateFair({ data: parsed.data });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Edição criada como rascunho.");
      setDuplicating(false);
      await router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: result.id } });
    } finally {
      setDuplicateBusy(false);
    }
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
            label: "Excluir rascunho",
            icon: Trash2,
            show: canDelete && fair.status === FairStatus.Evaluating,
            confirm: {
              title: "Excluir rascunho?",
              description: (
                <p>
                  A edição «{fair.name}» é excluída definitivamente. Só é possível sem vendas,
                  encomendas, despesas nem movimentos.
                </p>
              ),
              confirmLabel: "Excluir",
              destructive: true,
            },
            run: () =>
              action.run(() => deleteFair({ data: { id: fair.id } }), {
                success: "Rascunho excluído.",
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
            <DialogTitle className="flex items-center gap-2">
              <Ban className="size-5 text-muted-foreground" aria-hidden="true" />
              {cancelling === "rejected" ? "Candidatura recusada" : "Cancelar participação"}
            </DialogTitle>
            <DialogDescription>
              {cancelling === "cancelled"
                ? "As reservas de estoque não usadas são libertadas. Vendas e despesas já registradas não se alteram: uma taxa paga continua registrada e não se presume reembolso."
                : "O estado fica registrado com o motivo."}
            </DialogDescription>
          </DialogHeader>
          <TextAreaField
            id="fair-reason"
            label="Motivo"
            tip={
              cancelling === "rejected"
                ? { label: "Sobre o motivo", content: "Opcional: o que a organização respondeu." }
                : undefined
            }
            rows={3}
            maxLength={300}
            value={reason}
            onValueChange={setReason}
            disabled={action.busy}
          />
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => setCancelling(null)}
            >
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={action.busy}
              onClick={() => void confirmClosing()}
            >
              <Ban aria-hidden="true" />
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={duplicating} onOpenChange={(next) => !duplicateBusy && setDuplicating(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Copy className="size-5 text-muted-foreground" aria-hidden="true" />
              Duplicar edição
            </DialogTitle>
            <DialogDescription>
              Copia condições, checklist, custos previstos e lista de artigos como rascunho. Não
              copia vendas, reservas, movimentos nem despesas.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField
              id="dup-edition"
              label="Edição"
              value={edition}
              onValueChange={setEdition}
              disabled={duplicateBusy}
            />
            <DatePickerField
              id="dup-start"
              label="Início"
              value={starts}
              onChange={setStarts}
              required
              disabled={duplicateBusy}
            />
            <DatePickerField
              id="dup-end"
              label="Fim"
              value={ends}
              onChange={setEnds}
              required
              disabled={duplicateBusy}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={duplicateBusy}
              onClick={() => setDuplicating(false)}
            >
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="button" disabled={duplicateBusy} onClick={() => void submitDuplicate()}>
              <Copy aria-hidden="true" />
              {duplicateBusy ? "Duplicando…" : "Duplicar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
