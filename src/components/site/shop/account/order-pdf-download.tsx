import { useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopCompactButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { AccountOrder } from "@/lib/site/shop/account/account-orders-types";

const REVOKE_DELAY_MS = 10_000;

export function OrderPdfDownload({ order }: { order: AccountOrder }) {
  const language = useShopLanguage();
  const texts = useShopTexts().account.orderDetail;
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const download = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const { buildOrderDetailsPdf } = await import("@/lib/site/shop/account/order-details-pdf");
      const { blob, fileName } = await buildOrderDetailsPdf(order, texts, language);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        disabled={busy}
        aria-label={texts.pdf.buttonFor(order.code)}
        onClick={() => void download()}
        className={shopCompactButtonClass}
      >
        {busy ? texts.pdf.preparing : failed ? texts.pdf.retry : texts.pdf.button}
      </button>
      {failed ? (
        <AccountMessage message={texts.pdf.failed} kind={AccountMessageKind.Error} />
      ) : null}
    </div>
  );
}
