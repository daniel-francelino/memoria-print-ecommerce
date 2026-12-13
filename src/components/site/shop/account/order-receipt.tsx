import { useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopCompactButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { getAccountReceiptUrl } from "@/lib/site/shop/account/account-receipt.functions";

const openDocument = (url: string) => {
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) window.location.assign(url);
};

export function OrderReceipt({ number }: { number: string }) {
  const texts = useShopTexts().receipt;
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const open = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await getAccountReceiptUrl({ data: { number } });
      if (result.ok) openDocument(result.url);
      else setFailed(true);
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
        aria-label={texts.buttonFor(number)}
        onClick={() => void open()}
        className={shopCompactButtonClass}
      >
        {busy ? texts.opening : failed ? texts.retry : texts.button}
      </button>
      {failed ? <AccountMessage message={texts.failed} kind={AccountMessageKind.Error} /> : null}
    </div>
  );
}
