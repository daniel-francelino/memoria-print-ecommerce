import { useState, type FormEvent } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { ClaimCta } from "@/components/site/shop/claim-cta";
import { CodeEntry } from "@/components/site/shop/code-entry";
import { TrackingOrderView } from "@/components/site/shop/tracking-order-view";
import { shopButtonContentClass } from "@/components/site/shop/shop-styles";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import type {
  TrackingOrder,
  TrackingRequest,
  TrackingRequestOutcome,
  TrackingVerify,
  TrackingVerifyOutcome,
} from "@/lib/site/shop/tracking-types";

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
  useBusyFocusReturn(busy);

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

  const verify = () => {
    void run(async () => {
      const outcome = await onVerify({ order, email, code });
      if (outcome.ok) return setFound(outcome.order);
      setMessage(outcome.message);
    });
  };

  if (found) {
    return (
      <div className="flex flex-col gap-6">
        <TrackingOrderView order={found} />
        <ClaimCta />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form method="post" onSubmit={request} aria-busy={busy} className="flex flex-col gap-4">
        <FieldGroup
          legend={texts.request}
          hideLegend
          disabled={busy}
          bodyClassName="flex flex-col gap-4"
        >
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
          <button
            type="submit"
            disabled={busy}
            className={siteButtonClass("md", shopButtonContentClass)}
          >
            {busy ? <BusySpinner /> : null}
            {busy ? texts.busy : texts.request}
          </button>
        </FieldGroup>
      </form>
      {message ? (
        <p role="status" className="text-sm text-tinta">
          {message}
        </p>
      ) : null}
      {requested ? (
        <CodeEntry
          name="track-code"
          label={texts.code}
          submitLabel={busy ? texts.busy : texts.verify}
          value={code}
          onChange={setCode}
          onSubmit={verify}
          busy={busy}
        />
      ) : null}
    </div>
  );
}
