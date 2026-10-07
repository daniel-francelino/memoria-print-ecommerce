import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { movementSchema } from "@/lib/stock/schemas";
import { registerMovement } from "@/lib/stock/stock.functions";
import { formatQuantity, isWholeUnit, type StockItem } from "@/lib/stock/types";

type Kind = "entry" | "exit" | "adjustment";

const kindLabels: Record<Kind, string> = {
  entry: "Entrada (receber material)",
  exit: "Saída (consumo, perda)",
  adjustment: "Contagem de inventário",
};

const parse = (text: string) => {
  const cleaned = text.trim().replace(",", ".");
  return cleaned === "" ? Number.NaN : Number(cleaned);
};

/** Register an entry, an exit or a count, with the resulting balance shown before saving. */
export function MovementForm({
  item,
  onRefreshingChange,
}: {
  item: StockItem;
  /** True while the movement is saved and the page data reloads: the cards show skeletons meanwhile. */
  onRefreshingChange?: (refreshing: boolean) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useFormSubmit();
  const [reloading, setReloading] = useState(false);
  const [kind, setKind] = useState<Kind>("entry");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  // One key per attempt: a retry after a network error never creates a second movement.
  const attempt = useRef(crypto.randomUUID());

  const refreshing = form.busy || reloading;
  useEffect(() => {
    onRefreshingChange?.(refreshing);
    return () => onRefreshingChange?.(false);
  }, [refreshing, onRefreshingChange]);

  const value = parse(quantity);
  const valid = Number.isFinite(value) && value >= 0;
  const delta = !valid
    ? null
    : kind === "entry"
      ? value
      : kind === "exit"
        ? -value
        : value - item.physical;
  const after = delta === null ? null : item.physical + delta;
  const problem =
    delta === null
      ? null
      : kind !== "adjustment" && value <= 0
        ? "A quantidade tem de ser superior a zero."
        : after !== null && after < 0
          ? "O saldo ficaria negativo."
          : after !== null && after < item.reserved
            ? kind === "adjustment"
              ? "A contagem é inferior ao stock reservado."
              : "O stock reservado para encomendas não pode ser consumido."
            : kind === "adjustment" && delta === 0
              ? "A contagem é igual ao saldo atual."
              : null;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      movementSchema,
      { itemId: item.id, kind, quantity: value, reason, idempotencyKey: attempt.current },
      (data) => registerMovement({ data }),
      async () => {
        toast.success(kind === "adjustment" ? "Contagem registada." : "Movimento registado.");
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
      },
    );
  }

  return (
    <form
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <h2 className="font-display text-xl text-foreground">Registar movimento</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="movement-kind">Tipo</Label>
          <Select value={kind} onValueChange={(next) => setKind(next as Kind)} disabled={form.busy}>
            <SelectTrigger id="movement-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(kindLabels) as Kind[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {kindLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field
          id="movement-quantity"
          label={kind === "adjustment" ? "Quantidade contada" : "Quantidade"}
          required
          inputMode="decimal"
          hint={isWholeUnit(item.unit) ? "Número inteiro." : "Até 3 casas decimais."}
          error={form.errors["quantity"]}
          value={quantity}
          disabled={form.busy}
          onChange={(event) => setQuantity(event.target.value)}
        />
      </div>

      <Field
        id="movement-reason"
        label="Motivo ou origem"
        required
        hint="Por exemplo: compra à gráfica, consumo na encomenda OS-2026-0003, contagem de outubro."
        error={form.errors["reason"]}
        value={reason}
        disabled={form.busy}
        maxLength={300}
        onChange={(event) => setReason(event.target.value)}
      />

      {after !== null ? (
        <p
          role="status"
          className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {problem ??
            `Saldo resultante: ${formatQuantity(after, item.unit)} (${delta! >= 0 ? "+" : ""}${formatQuantity(delta!, item.unit)}). Disponível: ${formatQuantity(after - item.reserved, item.unit)}.`}
        </p>
      ) : null}

      <FormError message={form.error} />
      <Button type="submit" disabled={form.busy || problem !== null}>
        {form.busy ? "A registar…" : "Registar"}
      </Button>
    </form>
  );
}
