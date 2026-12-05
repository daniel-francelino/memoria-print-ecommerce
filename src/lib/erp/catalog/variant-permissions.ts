import { Action, can } from "@/lib/shared/auth/actions";

type Auth = Parameters<typeof can>[0];

export const variantMoneyAccess = (auth: Auth) => {
  const canEditPrice = can(auth, Action.Prices.Update);
  return { canEditPrice, canEditCost: can(auth, Action.Costs.View) && canEditPrice };
};
