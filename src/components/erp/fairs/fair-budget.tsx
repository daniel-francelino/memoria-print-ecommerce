import { Plus, Wallet, X } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { NumberField, TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shared/ui/dialog";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { deleteFairBudgetItem, saveFairBudgetItem } from "@/lib/erp/fairs/fairs.functions";
import { budgetSchema } from "@/lib/erp/fairs/schemas";
import { type FairDetail } from "@/lib/erp/fairs/types";
import { formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { AddButton, RemoveButton, Section, useRun } from "./fair-panels-shared";

/** Planned costs: no financial effect. Empty amount means unknown, which is different from zero. */
export function FairBudget({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canEdit = can(auth, "costs.manage") && can(auth, "fairs.update");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (fair.budget === null) return null;
  const known = fair.budget.reduce((sum, item) => sum + (item.amountCents ?? 0), 0);
  const unknown = fair.budget.filter((item) => item.amountCents === null).length;

  async function add() {
    setError(null);
    const cents = parseEurosToCents(amount);
    const parsed = budgetSchema.safeParse({
      fairId: fair.id,
      category,
      description,
      amountCents: cents === undefined ? null : cents,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados.");
      return;
    }
    const ok = await run(() => saveFairBudgetItem({ data: parsed.data }), "Custo previsto salvo.");
    if (ok) {
      setCategory("");
      setDescription("");
      setAmount("");
      setAdding(false);
    }
  }

  function openAdd() {
    setCategory("");
    setDescription("");
    setAmount("");
    setError(null);
    setAdding(true);
  }

  return (
    <Section
      title="Custos previstos"
      icon={Wallet}
      action={canEdit ? <AddButton label="Adicionar custo" onClick={openAdd} /> : undefined}
      tip={{
        label: "Sobre os custos previstos",
        content:
          "Previsões sem efeito financeiro: uma taxa prevista só vira despesa quando for registrada em «Despesas».",
      }}
    >
      {fair.budget.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Nenhum custo previsto"
          description="Acrescente a taxa de inscrição, o transporte ou o material para ver quanto a feira deve custar."
          action={
            canEdit ? (
              <Button type="button" onClick={openAdd}>
                <Plus aria-hidden="true" />
                Adicionar custo
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-1 text-sm">
          {fair.budget.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-foreground">
                {item.category}
                {item.description ? ` · ${item.description}` : ""}
              </span>
              <span className="flex items-center gap-2 text-muted-foreground">
                {item.amountCents === null ? "Por apurar" : formatMoney(item.amountCents)}
                {canEdit ? (
                  <RemoveButton
                    label={`Remover o custo ${item.category}`}
                    disabled={busy}
                    onClick={() => void run(() => deleteFairBudgetItem({ data: { id: item.id } }))}
                  />
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-foreground">
        Total conhecido: <strong>{formatMoney(known)}</strong>
        {unknown > 0 ? ` (+ ${unknown} por apurar)` : ""}
      </p>
      <Dialog open={adding} onOpenChange={(next) => !busy && setAdding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="size-5 text-muted-foreground" aria-hidden="true" />
              Novo custo previsto
            </DialogTitle>
            <DialogDescription>
              Sem efeito financeiro: deixe o valor vazio se ainda não souber quanto vai custar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="bud-cat"
                label="Categoria"
                maxLength={80}
                placeholder="Ex.: Inscrição"
                value={category}
                onValueChange={setCategory}
                disabled={busy}
              />
              <NumberField
                id="bud-amount"
                label="Valor "
                placeholder="Por apurar"
                value={amount}
                onValueChange={setAmount}
                disabled={busy}
              />
            </div>
            <TextField
              id="bud-desc"
              label="Descrição"
              maxLength={200}
              value={description}
              onValueChange={setDescription}
              disabled={busy}
            />
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setAdding(false)}
            >
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void add()}>
              <Plus aria-hidden="true" />
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
