import { X } from "lucide-react";

import { Field } from "@/components/shared/admin/auth-shell";
import { MoneyField, TextAreaField } from "@/components/shared/admin/form-fields";
import type { EditorLine } from "@/components/erp/orders/order-editor-lines";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Button } from "@/components/shared/ui/button";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { Supply, Offer } from "@/lib/erp/catalog/types";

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
  const thumb = useVariantThumbs([line.variantId])[line.variantId];
  return (
    <li className="space-y-3 rounded-xl border border-border bg-background p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <ZoomableThumb url={thumb} title={line.title} className="size-14 rounded-lg" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{line.title}</p>
            <p className="text-xs text-muted-foreground">
              {line.sku} · {line.supply === Supply.Stock ? "Em estoque" : "Por encomenda"}
              {line.supply === Supply.Stock && line.available !== null
                ? ` · disponível ${line.available}`
                : ""}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remover ${line.title}`}
          title="Remover"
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
          label="Preço unitário "
          disabled={!canPrice}
          value={line.price}
          onValueChange={(price) => onChange({ price })}
        />
        <MoneyField
          id={`line-discount-${line.key}`}
          label="Desconto "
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
