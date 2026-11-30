import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  clearCart,
  getCart,
  removeCartItem,
  setCartQuantity,
} from "@/lib/site/shop/cart.functions";
import type { Cart } from "@/lib/site/shop/cart-types";

type CartResponse = { ok: true; cart: Cart | null } | { ok: false; message: string };

export const useCart = () =>
  useQuery({
    queryKey: [QueryKey.ShopCart],
    queryFn: async () => {
      const result = await getCart();
      if (!result.ok) throw new Error(result.message);
      return result.cart;
    },
  });

export const useCartMutation = <Input>(run: (input: Input) => Promise<CartResponse>) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Input) => {
      const result = await run(input);
      if (!result.ok) throw new Error(result.message);
      return result.cart;
    },
    onSuccess: (cart) => client.setQueryData([QueryKey.ShopCart], cart),
    onError: () => client.invalidateQueries({ queryKey: [QueryKey.ShopCart] }),
  });
};

export const useCartActions = () => ({
  setQuantity: useCartMutation((input: { variantId: string; quantity: number }) =>
    setCartQuantity({ data: input }),
  ),
  remove: useCartMutation((variantId: string) => removeCartItem({ data: { variantId } })),
  clear: useCartMutation((_: void) => clearCart()),
});
