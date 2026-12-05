import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  WaitlistPageKind,
  WaitlistPageState,
  initialWaitlistState,
  waitlistPageCopy,
} from "@/lib/site/shop/waitlist-page";

export function WaitlistTokenPage({
  kind,
  token,
  onRun,
}: {
  kind: WaitlistPageKind;
  token: string | undefined;
  onRun: (token: string) => Promise<boolean>;
}) {
  const texts = useShopTexts().waitlistPages;
  const language = useShopLanguage();
  const [state, setState] = useState<WaitlistPageState>(() => initialWaitlistState(token));
  const started = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const run = useCallback(() => {
    if (token === undefined || started.current) return;
    started.current = true;
    setState(WaitlistPageState.Working);
    onRun(token)
      .then((done) => setState(done ? WaitlistPageState.Done : WaitlistPageState.Invalid))
      .catch(() => setState(WaitlistPageState.Invalid));
  }, [token, onRun]);

  useEffect(() => {
    if (state !== WaitlistPageState.Working) headingRef.current?.focus();
  }, [state]);

  const copy = waitlistPageCopy(texts, kind, state);
  const working = state === WaitlistPageState.Working;
  const finished = state === WaitlistPageState.Done || state === WaitlistPageState.Invalid;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6" aria-busy={working}>
      {working ? (
        <p role="status" className="text-tinta-suave">
          {texts.working}
        </p>
      ) : (
        <section
          role={state === WaitlistPageState.Ready ? undefined : "status"}
          className="flex flex-col gap-3"
        >
          <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl text-tinta">
            {copy.title}
          </h1>
          <p className="text-tinta-suave">{copy.lead}</p>
        </section>
      )}
      {state === WaitlistPageState.Ready ? (
        <button type="button" onClick={run} className={`${siteButtonClass("md")} self-start`}>
          {kind === WaitlistPageKind.Confirm ? texts.confirmButton : texts.forgetButton}
        </button>
      ) : null}
      {finished ? (
        <nav className="flex flex-col items-start gap-1">
          <Link
            to="/$lang/collection"
            params={{ lang: language }}
            className={siteButtonClass("md")}
          >
            {texts.catalog}
          </Link>
          <Link to="/" className={shopLinkClass}>
            {texts.home}
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
