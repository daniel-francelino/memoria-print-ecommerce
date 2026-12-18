import { useQueryClient } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";
import { useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import {
  shopButtonIconClass,
  shopCompactButtonClass,
  shopLinkClass,
} from "@/components/site/shop/shop-styles";
import { pulseBag } from "@/components/site/shop/use-bag-pulse";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { reorderAccountOrder } from "@/lib/site/shop/account/account-reorder.functions";
import {
  ReorderFailureKind,
  ReorderLineStatus,
  type AccountReorderOutcome,
} from "@/lib/site/shop/account/account-reorder-types";
import { bagPath } from "@/lib/shared/content/store-paths";

type ReorderTexts = ReturnType<typeof useShopTexts>["reorder"];

const failureText = (texts: ReorderTexts, kind: ReorderFailureKind): string => {
  if (kind === ReorderFailureKind.NotFound) return texts.notFound;
  if (kind === ReorderFailureKind.Empty) return texts.empty;
  if (kind === ReorderFailureKind.MarketClosed) return texts.marketClosed;
  return texts.failed;
};

const reasonText = (texts: ReorderTexts, status: ReorderLineStatus): string => {
  if (status === ReorderLineStatus.Unavailable) return texts.unavailable;
  if (status === ReorderLineStatus.Limit) return texts.limit;
  if (status === ReorderLineStatus.Closed) return texts.closed;
  return texts.lineFailed;
};

export function ReorderButton({ number }: { number: string }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().reorder;
  const queryClient = useQueryClient();
  const { market } = useSelectedMarket();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [outcome, setOutcome] = useState<AccountReorderOutcome | null>(null);

  const run = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setOutcome(null);
    try {
      const result = await reorderAccountOrder({ data: { number, marketId: market?.id } });
      setOutcome(result);
      if (result.ok && result.added > 0) {
        await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
        pulseBag();
      }
    } catch {
      setOutcome({ ok: false, kind: ReorderFailureKind.Failed, message: texts.failed });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const issues = outcome?.ok
    ? outcome.results.filter((entry) => entry.status !== ReorderLineStatus.Added)
    : [];

  return (
    <div className="flex flex-col items-stretch gap-2">
      <button
        type="button"
        disabled={busy}
        aria-label={busy ? texts.adding : texts.buttonFor(number)}
        onClick={() => void run()}
        className={`${shopCompactButtonClass} w-full gap-2`}
      >
        <RotateCw className={shopButtonIconClass} aria-hidden />
        {busy ? texts.adding : texts.button}
      </button>
      {outcome && !outcome.ok ? (
        <AccountMessage
          message={failureText(texts, outcome.kind)}
          kind={AccountMessageKind.Error}
        />
      ) : null}
      {outcome?.ok ? (
        <AccountMessage
          message={
            outcome.added > 0
              ? texts.summary(outcome.added, outcome.results.length)
              : texts.noneAdded
          }
          kind={outcome.added > 0 ? AccountMessageKind.Info : AccountMessageKind.Error}
        />
      ) : null}
      {issues.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm text-tinta-suave">
          {issues.map((entry, index) => (
            <li key={`${entry.name}-${index}`}>
              {texts.lineIssue(entry.name, reasonText(texts, entry.status))}
            </li>
          ))}
        </ul>
      ) : null}
      {outcome?.ok && outcome.added > 0 ? (
        <a href={bagPath(lang)} className={shopLinkClass}>
          {texts.viewBag}
        </a>
      ) : null}
    </div>
  );
}
