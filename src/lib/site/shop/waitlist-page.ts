import type { ShopTexts } from "@/lib/site/shop/shop-texts";

export const WaitlistPageKind = { Confirm: "confirm", Forget: "forget" } as const;
export type WaitlistPageKind = (typeof WaitlistPageKind)[keyof typeof WaitlistPageKind];

export const WaitlistPageState = {
  Ready: "ready",
  Working: "working",
  Done: "done",
  Invalid: "invalid",
} as const;
export type WaitlistPageState = (typeof WaitlistPageState)[keyof typeof WaitlistPageState];

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const isWaitlistToken = (token: string | undefined): token is string =>
  token !== undefined && TOKEN_PATTERN.test(token);

export const initialWaitlistState = (token: string | undefined): WaitlistPageState =>
  isWaitlistToken(token) ? WaitlistPageState.Ready : WaitlistPageState.Invalid;

export const waitlistPageCopy = (
  texts: ShopTexts["waitlistPages"],
  kind: WaitlistPageKind,
  state: WaitlistPageState,
): { title: string; lead: string } => {
  const confirm = kind === WaitlistPageKind.Confirm;
  if (state === WaitlistPageState.Invalid) {
    return { title: texts.invalidTitle, lead: texts.invalidLead };
  }
  if (state === WaitlistPageState.Done) {
    return confirm
      ? { title: texts.confirmedTitle, lead: texts.confirmedLead }
      : { title: texts.forgottenTitle, lead: texts.forgottenLead };
  }
  return confirm
    ? { title: texts.promptConfirmTitle, lead: texts.promptConfirmLead }
    : { title: texts.promptForgetTitle, lead: texts.promptForgetLead };
};
