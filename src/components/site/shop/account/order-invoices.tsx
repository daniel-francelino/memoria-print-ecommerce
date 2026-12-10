import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopAccountCardClass, shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  getAccountInvoiceUrl,
  listAccountInvoices,
} from "@/lib/site/shop/account/account-invoices.functions";
import {
  AccountInvoiceKind,
  isSafeInvoiceUrl,
  type AccountInvoice,
} from "@/lib/site/shop/account/account-invoices-types";

const referenceOf = (invoice: AccountInvoice) => `${invoice.series} ${invoice.number}`.trim();

const openDocument = (url: string) => {
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) window.location.assign(url);
};

export function OrderInvoices({ number }: { number: string }) {
  const texts = useShopTexts().invoices;
  const running = useRef(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: [QueryKey.AccountInvoices, number],
    queryFn: () => listAccountInvoices({ data: { number } }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const open = async (invoice: AccountInvoice) => {
    if (running.current) return;
    running.current = true;
    setOpenId(invoice.id);
    setFailedId(null);
    try {
      const result = await getAccountInvoiceUrl({ data: { number, document: invoice.id } });
      if (result.ok && isSafeInvoiceUrl(result.url, import.meta.env.DEV)) {
        openDocument(result.url);
      } else setFailedId(invoice.id);
    } catch {
      setFailedId(invoice.id);
    } finally {
      running.current = false;
      setOpenId(null);
    }
  };

  if (query.isPending) {
    return (
      <p role="status" aria-live="polite" className="min-h-11 text-sm text-tinta-suave">
        {texts.loading}
      </p>
    );
  }
  const items = query.data?.ok ? query.data.items : [];
  if (items.length === 0) return null;

  return (
    <section
      className={cn(shopAccountCardClass, "flex flex-col gap-2")}
      aria-labelledby="order-invoices-heading"
    >
      <h2 id="order-invoices-heading" className="font-display text-xl text-tinta">
        {texts.heading}
      </h2>
      <ul aria-label={texts.listLabel} className="flex flex-col">
        {items.map((invoice) => {
          const label =
            invoice.kind === AccountInvoiceKind.CreditNote ? texts.creditNote : texts.invoice;
          const reference = referenceOf(invoice);
          return (
            <li
              key={invoice.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-borda py-3"
            >
              <span className="flex flex-col gap-1">
                <span className="font-semibold text-tinta">{label}</span>
                <span className="text-sm text-tinta-suave">
                  {reference} · {formatDate(invoice.issuedAt)}
                </span>
              </span>
              <button
                type="button"
                disabled={openId !== null}
                aria-label={texts.openFor(label, reference)}
                onClick={() => void open(invoice)}
                className={shopSecondaryButtonClass}
              >
                {openId === invoice.id
                  ? texts.opening
                  : failedId === invoice.id
                    ? texts.retry
                    : texts.open}
              </button>
              {failedId === invoice.id ? (
                <div className="basis-full">
                  <AccountMessage message={texts.failed} kind={AccountMessageKind.Error} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
