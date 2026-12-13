export type CheckoutGate = { allow: true } | { allow: false; reason: "account_required" };

export const decideCheckoutGate = (session: { signedIn: boolean }): CheckoutGate =>
  session.signedIn ? { allow: true } : { allow: false, reason: "account_required" };
