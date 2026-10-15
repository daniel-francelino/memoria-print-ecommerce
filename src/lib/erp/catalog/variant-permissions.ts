import { can } from "@/lib/shared/auth/actions";

type Auth = Parameters<typeof can>[0];

export const variantMoneyAccess = (auth: Auth) => {
  const canEditPrice = can(auth, "prices.update");
  return { canEditPrice, canEditCost: can(auth, "costs.view") && canEditPrice };
};
