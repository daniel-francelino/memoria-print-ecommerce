import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  ChevronLeft,
  Clock,
  MessageCircleReply,
  MessageCircleMore,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { supportCategoryLabel, supportStatusLabel } from "@/lib/site/shop/support/support-view";
import { SupportStatus, type SupportCategory } from "@/lib/site/support/support-types";

const STATUS_ICON: Record<SupportStatus, LucideIcon> = {
  [SupportStatus.Open]: Clock,
  [SupportStatus.Answered]: MessageCircleReply,
  [SupportStatus.WaitingCustomer]: MessageCircleMore,
  [SupportStatus.Closed]: CheckCircle2,
};

export function SupportChatHeader({
  status,
  category,
  orderNumber,
  action,
}: {
  status: SupportStatus;
  category: SupportCategory;
  orderNumber: string | null;
  action: ReactNode;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().support;
  const StatusIcon = STATUS_ICON[status];
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-borda px-2 py-1 sm:px-3">
      <Link
        to="/$lang/account/support"
        params={{ lang }}
        aria-label={texts.back}
        className={shopMutedLinkClass}
      >
        <ChevronLeft className="size-5" aria-hidden />
        <span className="hidden sm:inline">{texts.back}</span>
        <span className="sm:hidden">{texts.backShort}</span>
      </Link>
      <div className="ml-auto flex min-w-0 flex-col items-end text-xs text-tinta-suave">
        <span className="inline-flex items-center gap-1 font-semibold text-tinta">
          <StatusIcon className="size-3.5" aria-hidden />
          {supportStatusLabel(texts, status)}
        </span>
        <span className="max-w-full truncate">
          {supportCategoryLabel(texts, category)}
          {orderNumber ? ` · ${texts.orderRef(orderNumber)}` : ""}
        </span>
      </div>
      {action}
    </div>
  );
}
