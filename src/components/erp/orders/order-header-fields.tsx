import { MoneyField, SelectField, type SelectOption } from "@/components/shared/admin/form-fields";
import { ClipboardList } from "lucide-react";
import { CustomerPicker, type PickedCustomer } from "@/components/erp/customers/customer-picker";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import {
  channelLabels,
  deliveryMethodLabels,
  paymentTermsLabels,
  priorityLabels,
  type Assignee,
  type Channel,
  type DeliveryMethod,
  type PaymentTerms,
  type Priority,
} from "@/lib/erp/orders/types";

/** Select value standing for "not set" (a Select cannot hold an empty value). */
export const NONE = "none";

export type OrderHeader = {
  customer: PickedCustomer | null;
  channel: Channel;
  dueDate: string;
  responsibleId: string;
  priority: Priority;
  delivery: DeliveryMethod;
  terms: PaymentTerms | typeof NONE;
  deposit: string;
};

const toOptions = (labels: Record<string, string>): SelectOption[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

const notSet: SelectOption = { value: NONE, label: "Por indicar" };

/** Customer and commercial terms of an order. */
export function OrderHeaderFields({
  header,
  onChange,
  assignees,
  errors,
  disabled,
}: {
  header: OrderHeader;
  onChange: (patch: Partial<OrderHeader>) => void;
  assignees: Assignee[];
  errors: Record<string, string | undefined>;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-4">
      <legend className="flex items-center gap-2 font-display text-xl text-foreground">
<ClipboardList className="size-5 text-muted-foreground" aria-hidden="true" />
Pedido
</legend>
      <CustomerPicker
        value={header.customer}
        onChange={(customer) => onChange({ customer })}
        disabled={disabled}
        error={errors["customerId"]}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          id="order-channel"
          label="Canal de origem"
          value={header.channel}
          onValueChange={(value) => onChange({ channel: value as Channel })}
          options={toOptions(channelLabels)}
        />
        <DatePickerField
          id="order-due"
          label="Prazo prometido"
          clearable
          error={errors["dueDate"]}
          value={header.dueDate}
          onChange={(dueDate) => onChange({ dueDate })}
        />
        <SelectField
          id="order-responsible"
          label="Responsável"
          value={header.responsibleId}
          onValueChange={(responsibleId) => onChange({ responsibleId })}
          options={[
            notSet,
            ...assignees.map((person) => ({ value: person.id, label: person.name })),
          ]}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <SelectField
          id="order-priority"
          label="Prioridade"
          value={header.priority}
          onValueChange={(value) => onChange({ priority: value as Priority })}
          options={toOptions(priorityLabels)}
        />
        <SelectField
          id="order-delivery"
          label="Entrega"
          value={header.delivery}
          onValueChange={(value) => onChange({ delivery: value as DeliveryMethod })}
          options={toOptions(deliveryMethodLabels)}
        />
        <SelectField
          id="order-terms"
          label="Condições de pagamento"
          value={header.terms}
          onValueChange={(value) => onChange({ terms: value as PaymentTerms | typeof NONE })}
          options={[notSet, ...toOptions(paymentTermsLabels)]}
        />
        <MoneyField
          id="order-deposit"
          label="Sinal acordado "
          tip={{
            label: "Sobre o sinal acordado",
            content: "Apenas registrado: o recebimento chega com os Pagamentos.",
          }}
          error={errors["depositCents"]}
          value={header.deposit}
          onValueChange={(deposit) => onChange({ deposit })}
        />
      </div>
    </fieldset>
  );
}
