import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import {
  lineFromOrder,
  linesToItems,
  type EditorLine,
} from "@/components/erp/orders/order-editor-lines";
import {
  NONE,
  OrderHeaderFields,
  type OrderHeader,
} from "@/components/erp/orders/order-header-fields";
import { OrderLinesSection } from "@/components/erp/orders/order-lines-section";
import { Button } from "@/components/shared/ui/button";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { centsToEurosInput, parseEurosToCents } from "@/lib/shared/format";
import { setOrderFair } from "@/lib/erp/fairs/fairs.functions";
import { createOrder, updateOrder } from "@/lib/erp/orders/orders.functions";
import { createOrderSchema, updateOrderSchema } from "@/lib/erp/orders/schemas";
import type { Assignee, OrderDetail } from "@/lib/erp/orders/types";
import { Channel, Priority, DeliveryMethod } from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";

/** Draft of an order: header, customer and lines. Creates when there is no `order`. */
export function OrderEditor({
  order,
  assignees,
  defaultResponsibleId,
  fairId,
}: {
  order?: OrderDetail;
  assignees: Assignee[];
  defaultResponsibleId: string | null;
  /** Order captured at a fair: the edition is attached right after the draft is created. */
  fairId?: string | undefined;
}) {
  const router = useRouter();
  const auth = useAuth();
  const form = useFormSubmit();
  const permissions = {
    canPrice: can(auth, "prices.update"),
    canDiscount: can(auth, "sales.apply_discount"),
  };

  const [header, setHeader] = useState<OrderHeader>({
    customer: order?.customer ?? null,
    channel: order?.channel ?? Channel.Direct,
    dueDate: order?.dueDate ?? "",
    responsibleId: order?.responsibleId ?? defaultResponsibleId ?? NONE,
    priority: order?.priority ?? Priority.Normal,
    delivery: order?.deliveryMethod ?? DeliveryMethod.Pickup,
    terms: order?.paymentTerms ?? NONE,
    deposit: centsToEurosInput(order?.depositCents ?? 0),
  });
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [lines, setLines] = useState<EditorLine[]>(() => order?.lines.map(lineFromOrder) ?? []);
  const [dirty, setDirty] = useState(false);
  // Version returned by the last save: if the reload is late or stale, the next save does not
  // go out with an outdated version and get refused as "changed by someone else".
  const savedVersion = useRef(0);
  useUnsavedChanges(dirty);

  // Any edit makes the draft dirty (the form is small enough to not need field-by-field diffs).
  const touch =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setDirty(true);
    };

  function onSubmit(event: FormEvent) {
    event.preventDefault();

    const values = {
      customerId: header.customer?.id ?? null,
      channel: header.channel,
      dueDate: header.dueDate || null,
      responsibleId: header.responsibleId === NONE ? null : header.responsibleId,
      priority: header.priority,
      notes,
      deliveryMethod: header.delivery,
      depositCents: parseEurosToCents(header.deposit) ?? 0,
      paymentTerms: header.terms === NONE ? null : header.terms,
      items: linesToItems(lines, {
        price: permissions.canPrice,
        discount: permissions.canDiscount,
      }),
    };

    if (order) {
      void form.submit(
        updateOrderSchema,
        { ...values, id: order.id, version: Math.max(order.version, savedVersion.current) },
        (data) => updateOrder({ data }),
        async (result) => {
          savedVersion.current = result.version;
          toast.success("Rascunho salvo.");
          setDirty(false);
          await router.invalidate();
        },
      );
      return;
    }

    void form.submit(
      createOrderSchema,
      values,
      (data) => createOrder({ data }),
      async (result) => {
        if (fairId) {
          const linked = await setOrderFair({ data: { orderId: result.id, fairId } });
          if (!linked.ok) toast.error(linked.message);
        }
        toast.success("Rascunho criado.");
        bypassUnsavedGuard();
        await router.navigate({ to: "/admin/orders/$orderId", params: { orderId: result.id } });
      },
    );
  }

  const disabled = form.busy;

  return (
    <SectionCard as="form" className="space-y-6" ref={form.formRef} onSubmit={onSubmit} noValidate>
      <OrderHeaderFields
        header={header}
        onChange={touch((patch) => setHeader((current) => ({ ...current, ...patch })))}
        assignees={assignees}
        errors={form.errors}
        disabled={disabled}
      />

      <OrderLinesSection
        lines={lines}
        onChange={touch(setLines)}
        permissions={permissions}
        error={form.errors["items"]}
        disabled={disabled}
      />

      {/* eslint-disable-next-line no-restricted-syntax -- a fieldset without a legend: it only disables its fields */}
      <fieldset disabled={disabled}>
        <TextAreaField
          id="order-notes"
          label="Notas internas"
          rows={3}
          maxLength={2000}
          value={notes}
          onValueChange={touch(setNotes)}
        />
      </fieldset>

      <FormError message={form.error} />

      <div className="flex justify-end">
        <Button type="submit" disabled={disabled}>
          <Save aria-hidden="true" />
          {disabled ? "Salvando…" : order ? "Salvar rascunho" : "Criar rascunho"}
        </Button>
      </div>
    </SectionCard>
  );
}
