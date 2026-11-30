import { useState, type FormEvent } from "react";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { formatMoney } from "@/lib/shared/format";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  TRACKING_INVALID_MESSAGE,
  type TrackingOrder,
  type TrackingRequest,
  type TrackingRequestOutcome,
  type TrackingVerify,
  type TrackingVerifyOutcome,
} from "@/lib/site/shop/tracking-types";

const ORDER_LABEL = "Número do pedido";
const EMAIL_LABEL = "E-mail do pedido";
const CODE_LABEL = "Código recebido por e-mail";
const REQUEST_LABEL = "Enviar código";
const VERIFY_LABEL = "Ver pedido";
const BUSY_LABEL = "Aguarde…";
const STATUS_LABEL = "Situação";
const TOTAL_LABEL = "Total";
const STATUS_LABELS: Record<string, string> = {
  confirmed: "Confirmado",
  in_progress: "Em preparo",
  ready: "Pronto",
  delivering: "A caminho",
  completed: "Entregue",
  cancelled: "Cancelado",
};
const STATUS_FALLBACK = "Em andamento";
const CODE_PATTERN = /^[0-9]{6}$/;

function OrderSummary({ order }: { order: TrackingOrder }) {
  return (
    <section aria-live="polite" className="flex flex-col gap-2">
      <h2 className="font-display text-xl text-tinta">{order.number}</h2>
      <p className="text-tinta">
        {STATUS_LABEL}: {STATUS_LABELS[order.status] ?? STATUS_FALLBACK}
      </p>
      <ul className="text-sm text-tinta-suave">
        {order.lines.map((line) => (
          <li key={`${line.name}-${line.quantity}-${line.lineCents}`}>
            {line.quantity} × {line.name}
          </li>
        ))}
      </ul>
      <p className="text-tinta">
        {TOTAL_LABEL}: {formatMoney(order.totalCents, order.currency)}
      </p>
    </section>
  );
}

export function TrackForm({
  onRequest,
  onVerify,
}: {
  onRequest: (input: TrackingRequest) => Promise<TrackingRequestOutcome>;
  onVerify: (input: TrackingVerify) => Promise<TrackingVerifyOutcome>;
}) {
  const [order, setOrder] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [found, setFound] = useState<TrackingOrder | null>(null);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setMessage(null);
    setBusy(true);
    try {
      await action();
    } catch {
      setMessage(TRACKING_INVALID_MESSAGE);
    } finally {
      setBusy(false);
    }
  };

  const request = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const outcome = await onRequest({ order, email });
      setMessage(outcome.message);
    });
  };

  const verify = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const outcome = await onVerify({ order, email, code });
      if (outcome.ok) return setFound(outcome.order);
      setMessage(outcome.message);
    });
  };

  if (found) return <OrderSummary order={found} />;

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={request} className="flex flex-col gap-4">
        <CheckoutField
          name="track-order"
          label={ORDER_LABEL}
          value={order}
          onChange={(event) => setOrder(event.target.value)}
          required
        />
        <CheckoutField
          name="track-email"
          label={EMAIL_LABEL}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <button type="submit" disabled={busy} className={siteButtonClass("md")}>
          {busy ? BUSY_LABEL : REQUEST_LABEL}
        </button>
      </form>
      {message ? (
        <p role="status" className="text-sm text-tinta">
          {message}
        </p>
      ) : null}
      <form onSubmit={verify} className="flex flex-col gap-4">
        <CheckoutField
          name="track-code"
          label={CODE_LABEL}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          required
        />
        <button
          type="submit"
          disabled={busy || !CODE_PATTERN.test(code.trim())}
          className={siteButtonClass("md")}
        >
          {VERIFY_LABEL}
        </button>
      </form>
    </div>
  );
}
