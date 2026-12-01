import { Link2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Offer } from "@/lib/shared/enums";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { createCustomOrderLink } from "@/lib/erp/payments/gateway/custom-link/custom-link.functions";
import { OrderStatus, type OrderDetail } from "@/lib/erp/orders/types";

const OPEN_STATUSES: readonly OrderStatus[] = [
  OrderStatus.Confirmed,
  OrderStatus.InProgress,
  OrderStatus.Ready,
];

type Link = { url: string; amountCents: number; currency: string; expiresAt: string };

export function OrderCustomLink({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<Link | null>(null);
  const custom = order.lines.some((line) => line.offer === Offer.Custom);
  if (!custom || !OPEN_STATUSES.includes(order.status) || !can(auth, Action.Payments.Gateway)) {
    return null;
  }

  async function generate() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await createCustomOrderLink({
        data: { orderId: order.id, attemptId: crypto.randomUUID() },
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setLink(result);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard className="space-y-3" aria-label="Link de pagamento">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
          Link de pagamento
        </h2>
        <Button size="sm" loading={busy} onClick={() => void generate()}>
          Gerar link
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Só funciona depois que o cliente aceita o orçamento. O valor é o do orçamento aceito. Gerar
        um novo link invalida o anterior.
      </p>
      {link ? (
        <div className="space-y-1 text-sm">
          <p>
            {formatMoney(link.amountCents, link.currency)} · vale até{" "}
            {formatDateTime(link.expiresAt)}
          </p>
          <input
            readOnly
            aria-label="Link de pagamento"
            value={link.url}
            className="w-full rounded-md border bg-background px-2 py-1"
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}
    </SectionCard>
  );
}
