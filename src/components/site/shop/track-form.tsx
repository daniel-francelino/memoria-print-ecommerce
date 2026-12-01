import { useState, type FormEvent } from "react";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { OrderTimeline } from "@/components/site/shop/order-timeline";
import { TRACKING_STATUS_KEYS, type ShopTexts } from "@/lib/site/shop/shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import type {
  TrackingOrder,
  TrackingRequest,
  TrackingRequestOutcome,
  TrackingVerify,
  TrackingVerifyOutcome,
} from "@/lib/site/shop/tracking-types";

const CODE_PATTERN = /^[0-9]{6}$/;

const isTrackingStatus = (value: string): value is (typeof TRACKING_STATUS_KEYS)[number] =>
  (TRACKING_STATUS_KEYS as readonly string[]).includes(value);

const statusLabel = (status: string, texts: ShopTexts["track"]) =>
  isTrackingStatus(status) ? texts.statuses[status] : texts.statusFallback;

function OrderSummary({ order }: { order: TrackingOrder }) {
  const texts = useShopTexts().track;
  return (
    <section aria-live="polite" className="flex flex-col gap-2">
      <h2 className="font-display text-xl text-tinta">{order.number}</h2>
      {isTrackingStatus(order.status) ? null : (
        <p className="text-tinta">
          {texts.status}: {statusLabel(order.status, texts)}
        </p>
      )}
      <OrderTimeline status={order.status} />
      <ul className="text-sm text-tinta-suave">
        {order.lines.map((line) => (
          <li key={`${line.name}-${line.quantity}-${line.lineCents}`}>
            {line.quantity} × {line.name}
          </li>
        ))}
      </ul>
      <p className="text-tinta">
        {texts.total}: {formatMoney(order.totalCents, order.currency)}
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
  const texts = useShopTexts().track;
  const [order, setOrder] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [requested, setRequested] = useState(false);
  const [found, setFound] = useState<TrackingOrder | null>(null);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setMessage(null);
    setBusy(true);
    try {
      await action();
    } catch {
      setMessage(texts.invalid);
    } finally {
      setBusy(false);
    }
  };

  const request = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const outcome = await onRequest({ order, email });
      setMessage(outcome.message);
      setRequested(true);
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
          label={texts.order}
          value={order}
          onChange={(event) => setOrder(event.target.value)}
          required
        />
        <CheckoutField
          name="track-email"
          label={texts.email}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <button type="submit" disabled={busy} className={siteButtonClass("md")}>
          {busy ? texts.busy : texts.request}
        </button>
      </form>
      {message ? (
        <p role="status" className="text-sm text-tinta">
          {message}
        </p>
      ) : null}
      {requested ? (
        <form onSubmit={verify} className="flex flex-col gap-4">
          <CheckoutField
            name="track-code"
            label={texts.code}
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
            {texts.verify}
          </button>
        </form>
      ) : null}
    </div>
  );
}
