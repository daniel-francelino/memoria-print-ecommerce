import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCart } from "@/components/site/shop/use-cart";
import { useSelectedCurrency } from "@/components/site/shop/use-selected-currency";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { persistPreferredCurrency } from "@/lib/site/shop/account/account-preferences-sync";
import { setCartCurrency } from "@/lib/site/shop/cart.functions";

export const useCurrencyChange = () => {
  const queryClient = useQueryClient();
  const texts = useShopTexts().preferences;
  const cart = useCart();
  const { select } = useSelectedCurrency();

  return async (code: string) => {
    const current = cart.data;
    if (!current || current.currency === code) {
      select(code);
      void persistPreferredCurrency(queryClient, code);
      return;
    }
    try {
      const result = await setCartCurrency({ data: { currency: code } });
      if (!result.ok) throw new Error(result.message);
      queryClient.setQueryData([QueryKey.ShopCart], result.cart);
      select(code);
      void persistPreferredCurrency(queryClient, code);
    } catch {
      toast.error(texts.currencyChangeFailed);
      await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
    }
  };
};
