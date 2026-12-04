import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate } from "@/lib/shared/format";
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

export function OrderInvoices({ number }: { number: string }) {
  const texts = useShopTexts().invoices;
  const running = useRef(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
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
    setFailed(false);
    try {
      const result = await getAccountInvoiceUrl({ data: { number, document: invoice.id } });
      if (result.ok && isSafeInvoiceUrl(result.url, import.meta.env.DEV)) {
        window.location.assign(result.url);
      } else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setOpenId(null);
    }
  };

  const items = query.data?.ok ? query.data.items : [];
  if (items.length === 0) return null;

  return (
    <section className="flex flex-col gap-2" aria-labelledby="order-invoices-heading">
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
                {openId === invoice.id ? texts.opening : texts.open}
              </button>
            </li>
          );
        })}
      </ul>
      {failed ? <AccountMessage message={texts.failed} kind={AccountMessageKind.Error} /> : null}
    </section>
  );
}
