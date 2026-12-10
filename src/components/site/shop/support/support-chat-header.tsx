import { Link } from "@tanstack/react-router";
import { ChevronLeft, Circle } from "lucide-react";
import type { ReactNode } from "react";
import { shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { supportCategoryLabel, supportStatusLabel } from "@/lib/site/shop/support/support-view";
import type { SupportCategory, SupportStatus } from "@/lib/site/support/support-types";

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
          <Circle className="size-2 fill-current" aria-hidden />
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
