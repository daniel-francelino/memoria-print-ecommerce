import { Link } from "@tanstack/react-router";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDate } from "@/lib/shared/format";
import { supportCategoryLabel, supportStatusLabel } from "@/lib/site/shop/support/support-view";
import type { SupportTicketSummary } from "@/lib/site/support/support-types";

export function SupportRow({ ticket, index }: { ticket: SupportTicketSummary; index: number }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().support;
  return (
    <li>
      <Link
        to="/$lang/account/support/$number"
        params={{ lang, number: String(ticket.number) }}
        data-support-row={index}
        className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-borda bg-areia-clara p-4 transition-colors duration-150 motion-reduce:transition-none hover:bg-areia-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="break-words font-display text-xl text-tinta">{ticket.subject}</span>
          <span className="text-sm text-tinta-suave">
            {texts.ticketNumber(ticket.number)} · {supportCategoryLabel(texts, ticket.category)}
            {ticket.orderNumber ? ` · ${texts.orderRef(ticket.orderNumber)}` : ""}
          </span>
          <span className="text-sm text-tinta-suave">
            {texts.lastActivity(formatDate(ticket.updatedAt))}
          </span>
        </span>
        <span className="rounded-md border border-borda px-2 py-0.5 text-xs font-semibold text-tinta">
          {supportStatusLabel(texts, ticket.status)}
        </span>
      </Link>
    </li>
  );
}
