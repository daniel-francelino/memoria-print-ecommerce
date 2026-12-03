import { useCallback, useEffect, useRef, useState } from "react";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { NewsletterTokenInput } from "@/lib/site/newsletter/newsletter-types";

export const NewsletterPageKind = { Confirm: "confirm", Unsubscribe: "unsubscribe" } as const;
export type NewsletterPageKind = (typeof NewsletterPageKind)[keyof typeof NewsletterPageKind];

const PageState = {
  Ready: "ready",
  Working: "working",
  Done: "done",
  Invalid: "invalid",
} as const;
type PageState = (typeof PageState)[keyof typeof PageState];

const HOME_PATH = "/";
const CONFIRM_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center self-start rounded-full bg-terracota-escura px-6 py-3 text-sm font-semibold text-areia-clara transition-colors hover:bg-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function NewsletterTokenPage({
  kind,
  token,
  onRun,
}: {
  kind: NewsletterPageKind;
  token: string | undefined;
  onRun: (input: NewsletterTokenInput) => Promise<boolean>;
}) {
  const texts = useShopTexts().newsletter;
  const valid = token !== undefined && TOKEN_PATTERN.test(token);
  const confirm = kind === NewsletterPageKind.Confirm;
  const [state, setState] = useState<PageState>(
    !valid ? PageState.Invalid : confirm ? PageState.Ready : PageState.Working,
  );
  const started = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const run = useCallback(() => {
    if (!valid || started.current) return;
    started.current = true;
    setState(PageState.Working);
    onRun({ token })
      .then((done) => setState(done ? PageState.Done : PageState.Invalid))
      .catch(() => setState(PageState.Invalid));
  }, [valid, token, onRun]);

  useEffect(() => {
    if (!confirm) run();
  }, [confirm, run]);

  useEffect(() => {
    if (state !== PageState.Working) headingRef.current?.focus();
  }, [state]);

  const title =
    state === PageState.Invalid
      ? texts.invalidTitle
      : state === PageState.Ready
        ? texts.confirmPromptTitle
        : confirm
          ? texts.confirmedTitle
          : texts.unsubscribedTitle;
  const lead =
    state === PageState.Invalid
      ? texts.invalidLead
      : state === PageState.Ready
        ? texts.confirmPromptLead
        : confirm
          ? texts.confirmedLead
          : texts.unsubscribedLead;

  return (
    <div
      className="mx-auto flex w-full max-w-xl flex-col gap-6"
      aria-busy={state === PageState.Working}
    >
      {state === PageState.Working ? (
        <p role="status" className="text-tinta-suave">
          {texts.working}
        </p>
      ) : (
        <section
          role={state === PageState.Ready ? undefined : "status"}
          className="flex flex-col gap-3"
        >
          <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl text-tinta">
            {title}
          </h1>
          <p className="text-tinta-suave">{lead}</p>
        </section>
      )}
      {state === PageState.Ready ? (
        <button type="button" onClick={run} className={CONFIRM_BUTTON_CLASS}>
          {texts.confirmButton}
        </button>
      ) : null}
      {state === PageState.Done || state === PageState.Invalid ? (
        <a href={HOME_PATH} className={`${shopLinkClass} inline-flex min-h-11 items-center`}>
          {state === PageState.Invalid ? texts.resubscribe : texts.home}
        </a>
      ) : null}
    </div>
  );
}
