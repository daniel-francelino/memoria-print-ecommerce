import { X } from "lucide-react";

import { Field } from "@/components/admin/auth-shell";
import { MoneyField, TextAreaField } from "@/components/admin/form-fields";
import type { EditorLine } from "@/components/orders/order-editor-lines";
import { Button } from "@/components/ui/button";
import { Supply, Offer } from "@/lib/catalog/types";

/** What the user may change on a line, and the form error for the lines as a whole. */
export type LinePermissions = { canPrice: boolean; canDiscount: boolean };

/** One article of the order: what it is, quantity, price, discount and the briefing. */
export function OrderLineCard({
  line,
  onChange,
  onRemove,
  permissions,
  error,
}: {
  line: EditorLine;
  onChange: (patch: Partial<EditorLine>) => void;
  onRemove: () => void;
  permissions: LinePermissions;
  error?: string | undefined;
}) {
  const { canPrice, canDiscount } = permissions;
  return (
    <li className="space-y-3 rounded-xl border border-border bg-background p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{line.title}</p>
          <p className="text-xs text-muted-foreground">
            {line.sku} · {line.supply === Supply.Stock ? "Em stock" : "Por encomenda"}
            {line.supply === Supply.Stock && line.available !== null
              ? ` · disponível ${line.available}`
              : ""}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Retirar ${line.title}`}
          title="Retirar"
          onClick={onRemove}
        >
          <X aria-hidden="true" />
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          id={`line-qty-${line.key}`}
          label="Quantidade"
          inputMode="numeric"
          error={error}
          value={line.quantity}
          onChange={(event) => onChange({ quantity: event.target.value.replace(/\D/g, "") })}
        />
        <MoneyField
          id={`line-price-${line.key}`}
          label="Preço unitário (€)"
          hint={canPrice ? "Pode ajustar o preço." : "Preço do catálogo."}
          disabled={!canPrice}
          value={line.price}
          onValueChange={(price) => onChange({ price })}
        />
        <MoneyField
          id={`line-discount-${line.key}`}
          label="Desconto (€)"
          hint={canDiscount ? "Do total da linha." : "Sem permissão para descontos."}
          disabled={!canDiscount}
          value={line.discount}
          onValueChange={(discount) => onChange({ discount })}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextAreaField
          id={`line-briefing-${line.key}`}
          label={line.offer === Offer.Custom ? "Briefing" : "Notas da linha"}
          tip={
            line.offer === Offer.Custom
              ? {
                  label: "Sobre o briefing",
                  content:
                    "A memória do cliente, as referências e as instruções para criar a arte.",
                }
              : undefined
          }
          rows={2}
          maxLength={2000}
          value={line.briefing}
          onValueChange={(briefing) => onChange({ briefing })}
        />
        <TextAreaField
          id={`line-person-${line.key}`}
          label="Personalização"
          rows={2}
          maxLength={1000}
          value={line.personalization}
          onValueChange={(personalization) => onChange({ personalization })}
        />
      </div>
    </li>
  );
}
