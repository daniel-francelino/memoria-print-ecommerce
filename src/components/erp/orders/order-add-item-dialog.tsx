import { useRouter } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/shared/admin/auth-shell";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { TextField } from "@/components/shared/admin/form-fields";
import {
  lineFromChoice,
  linesToItems,
  type EditorLine,
} from "@/components/erp/orders/order-editor-lines";
import { OrderLineCard } from "@/components/erp/orders/order-line-card";
import { VariantPicker } from "@/components/erp/orders/variant-picker";
import { Button } from "@/components/shared/ui/button";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { addOrderItem } from "@/lib/erp/orders/orders.functions";
import { addOrderItemSchema } from "@/lib/erp/orders/schemas";
import type { OrderDetail } from "@/lib/erp/orders/types";

export function OrderAddItemButton({ order }: { order: OrderDetail }) {
  const router = useRouter();
  const auth = useAuth();
  const form = useFormSubmit();
  const [picking, setPicking] = useState(false);
  const [line, setLine] = useState<EditorLine | null>(null);
  const [reason, setReason] = useState("");
  const permissions = {
    canPrice: can(auth, Action.Prices.Update),
    canDiscount: can(auth, Action.Sales.ApplyDiscount),
  };

  const inOrder = order.lines.reduce<Record<string, number>>((sum, current) => {
    sum[current.variantId] = (sum[current.variantId] ?? 0) + current.quantity;
    return sum;
  }, {});

  function close() {
    setLine(null);
    setReason("");
    form.setError(null);
  }

  function submit() {
    if (!line) return;
    const [item] = linesToItems([line], {
      price: permissions.canPrice,
      discount: permissions.canDiscount,
    });
    void form.submit(
      addOrderItemSchema,
      { ...item, orderId: order.id, version: order.version, reason },
      (data) => addOrderItem({ data }),
      async () => {
        toast.success("Artigo adicionado à encomenda.");
        close();
        await router.invalidate();
      },
    );
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
        <Plus aria-hidden="true" />
        Adicionar artigo
      </Button>
      <VariantPicker
        open={picking}
        onOpenChange={setPicking}
        onPick={(choice) => setLine(lineFromChoice(choice))}
        inOrder={inOrder}
      />
      <FormDialog
        open={line !== null}
        onOpenChange={(next) => {
          if (!next && !form.busy) close();
        }}
        icon={Plus}
        title="Adicionar artigo à encomenda"
        description="O artigo entra na encomenda já confirmada: o estoque é reservado, o valor a receber sobe e a alteração fica no histórico."
        size="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        busy={form.busy}
        submitLabel="Adicionar artigo"
        submitIcon={Plus}
        form={{
          ref: form.formRef,
          onSubmit: (event) => {
            event.preventDefault();
            submit();
          },
          noValidate: true,
        }}
      >
        {line ? (
          <ul>
            <OrderLineCard
              line={line}
              permissions={permissions}
              error={form.errors["quantity"]}
              onChange={(patch) => setLine({ ...line, ...patch })}
              onRemove={close}
            />
          </ul>
        ) : null}
        <TextField
          id="add-item-reason"
          label="Motivo (opcional)"
          maxLength={200}
          value={reason}
          onValueChange={setReason}
          placeholder="Ex.: a cliente quis uma moldura para o print"
          error={form.errors["reason"]}
          disabled={form.busy}
        />
        <FormError message={form.error} />
      </FormDialog>
    </>
  );
}
