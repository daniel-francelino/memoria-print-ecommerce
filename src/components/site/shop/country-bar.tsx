import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/shared/ui/alert-dialog";
import { shopControlClass } from "@/components/site/shop/shop-styles";
import { useCart } from "@/components/site/shop/use-cart";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { discardCart } from "@/lib/site/shop/cart.functions";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";

export function CountryBar() {
  const shopTexts = useShopTexts();
  const texts = shopTexts.market;
  const queryClient = useQueryClient();
  const { markets, market, select } = useSelectedMarket();
  const cart = useCart();
  const [target, setTarget] = useState<PublicMarket | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const list = markets.data ?? [];
  if (!market) return null;

  const hasItems = (cart.data?.items.length ?? 0) > 0;

  const switchTo = async (next: PublicMarket): Promise<boolean> => {
    const result = await discardCart().catch(() => null);
    if (!result?.ok) return false;
    queryClient.setQueryData([QueryKey.ShopCart], null);
    select(next.countryCode);
    return true;
  };

  const pick = (country: string) => {
    const next = list.find((item) => item.countryCode === country);
    if (!next || next.id === market.id) return;
    if (hasItems && cart.data?.marketId !== next.id) {
      setTarget(next);
      return;
    }
    if (hasItems) {
      select(next.countryCode);
      return;
    }
    void switchTo(next);
  };

  const confirm = async () => {
    if (!target || pending) return;
    setPending(true);
    const done = await switchTo(target);
    setPending(false);
    setFailed(!done);
    if (done) setTarget(null);
  };

  return (
    <div className="border-b border-borda/70">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-6 py-1 text-sm text-tinta-suave">
        {list.length > 1 ? (
          <label className="flex items-center gap-2">
            {texts.buyingIn}
            <select
              className={cn(shopControlClass, "w-auto font-medium")}
              value={market.countryCode}
              onChange={(event) => pick(event.target.value)}
            >
              {list.map((item) => (
                <option key={item.id} value={item.countryCode}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="inline-flex min-h-11 items-center gap-1">
            {texts.buyingIn} <span className="font-medium text-tinta">{market.name}</span>
          </p>
        )}
      </div>
      <AlertDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) {
            setTarget(null);
            setFailed(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{texts.changeTitle}</AlertDialogTitle>
            <AlertDialogDescription>{texts.changeBody}</AlertDialogDescription>
          </AlertDialogHeader>
          {failed ? <p role="alert">{shopTexts.errors.cartAction}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{texts.changeCancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                void confirm();
              }}
            >
              {texts.changeConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
