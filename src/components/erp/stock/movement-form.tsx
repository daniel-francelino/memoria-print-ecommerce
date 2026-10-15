import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ArrowLeftRight } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { movementSchema } from "@/lib/erp/stock/schemas";
import { registerMovement } from "@/lib/erp/stock/stock.functions";
import { maskQuantity } from "@/lib/shared/format";
import {
  MovementKind,
  formatQuantity,
  isWholeUnit,
  type RegisterableMovementKind,
  type StockItem,
} from "@/lib/erp/stock/types";

const kindLabels: Record<RegisterableMovementKind, string> = {
  [MovementKind.Entry]: "Entrada (receber material)",
  [MovementKind.Exit]: "Saída (consumo, perda)",
  [MovementKind.Adjustment]: "Contagem de inventário",
};

const parse = (text: string) => {
  const cleaned = text.trim().replace(",", ".");
  return cleaned === "" ? Number.NaN : Number(cleaned);
};

/** Register an entry, an exit or a count, with the resulting balance shown before saving. */
export function MovementForm({
  item,
  onRefreshingChange,
  embedded = false,
  onSaved,
}: {
  item: StockItem;
  /** Inside a dialog: no card and no heading (the dialog has its own). */
  embedded?: boolean;
  /** Runs after the movement is saved and the lists reloaded (the dialog closes here). */
  onSaved?: () => void;
  /** True while the movement is saved and the page data reloads: the cards show skeletons meanwhile. */
  onRefreshingChange?: (refreshing: boolean) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useFormSubmit();
  const [reloading, setReloading] = useState(false);
  const [kind, setKind] = useState<RegisterableMovementKind>(MovementKind.Entry);
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  // One key per attempt: a retry after a network error never creates a second movement.
  const attempt = useRef(crypto.randomUUID());

  const refreshing = form.busy || reloading;
  useEffect(() => {
    onRefreshingChange?.(refreshing);
    return () => onRefreshingChange?.(false);
  }, [refreshing, onRefreshingChange]);

  const decimals = isWholeUnit(item.unit) ? 0 : 3;
  const value = parse(quantity);
  const valid = Number.isFinite(value) && value >= 0;
  const delta = !valid
    ? null
    : kind === MovementKind.Entry
      ? value
      : kind === MovementKind.Exit
        ? -value
        : value - item.physical;
  const after = delta === null ? null : item.physical + delta;
  const problem =
    delta === null
      ? null
      : kind !== MovementKind.Adjustment && value <= 0
        ? "A quantidade precisa ser maior que zero."
        : after !== null && after < 0
          ? "O saldo ficaria negativo."
          : after !== null && after < item.reserved
            ? kind === MovementKind.Adjustment
              ? "A contagem é inferior ao estoque reservado."
              : "O estoque reservado para encomendas não pode ser consumido."
            : kind === MovementKind.Adjustment && delta === 0
              ? "A contagem é igual ao saldo atual."
              : null;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      movementSchema,
      { itemId: item.id, kind, quantity: value, reason, idempotencyKey: attempt.current },
      (data) => registerMovement({ data }),
      async () => {
        toast.success(
          kind === MovementKind.Adjustment ? "Contagem registrada." : "Movimento registrado.",
        );
        attempt.current = crypto.randomUUID();
        setQuantity("");
        setReason("");
        setReloading(true);
        try {
          await Promise.all([
            router.invalidate(),
            queryClient.invalidateQueries({ queryKey: ["stock"] }),
          ]);
        } finally {
          setReloading(false);
        }
        onSaved?.();
      },
    );
  }

  return (
    <form
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={embedded ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5"}
    >
      {embedded ? null : (
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <ArrowLeftRight className="size-5 text-muted-foreground" aria-hidden="true" />
          Registrar movimento
        </h2>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="movement-kind"
          label="Tipo"
          tip={{
            label: "Sobre o tipo de movimento",
            content:
              "A entrada soma ao saldo, a saída subtrai e a contagem de inventário define o saldo pelo valor contado.",
          }}
          value={kind}
          onValueChange={(next) => setKind(next as RegisterableMovementKind)}
          options={(Object.keys(kindLabels) as RegisterableMovementKind[]).map((key) => ({
            value: key,
            label: kindLabels[key],
          }))}
          disabled={form.busy}
        />
        <TextField
          id="movement-quantity"
          label={kind === MovementKind.Adjustment ? "Quantidade contada" : "Quantidade"}
          required
          tip={{
            label: "Sobre a quantidade",
            content: isWholeUnit(item.unit) ? "Número inteiro." : "Até 3 casas decimais.",
          }}
          inputMode="decimal"
          error={form.errors["quantity"]}
          value={quantity}
          disabled={form.busy}
          onValueChange={(typed) => setQuantity(maskQuantity(typed, decimals))}
        />
      </div>

      <TextField
        id="movement-reason"
        label="Motivo ou origem"
        required
        tip={{
          label: "Sobre o motivo",
          content:
            "Por exemplo: compra à gráfica, consumo na encomenda OS-2026-0003, contagem de outubro.",
        }}
        counter
        maxLength={300}
        error={form.errors["reason"]}
        value={reason}
        disabled={form.busy}
        onValueChange={setReason}
      />

      {after !== null && delta !== null ? (
        <p
          role="status"
          className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {problem ??
            `Saldo resultante: ${formatQuantity(after, item.unit)} (${delta >= 0 ? "+" : ""}${formatQuantity(delta, item.unit)}). Disponível: ${formatQuantity(after - item.reserved, item.unit)}.`}
        </p>
      ) : null}

      <FormError message={form.error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={form.busy || problem !== null} loading={form.busy} loadingLabel="Registrando…">
          <ArrowLeftRight aria-hidden="true" />
          Registrar
        </Button>
      </div>
    </form>
  );
}
