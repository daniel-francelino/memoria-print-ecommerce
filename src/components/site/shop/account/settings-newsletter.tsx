import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Newspaper } from "lucide-react";
import { AccountCard } from "@/components/site/shop/account/account-card";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { NewsletterConsentField } from "@/components/site/shop/account/newsletter-consent-field";
import { SettingsNewsletterSkeleton } from "@/components/site/shop/account/settings-skeleton";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  getAccountNewsletter,
  setAccountNewsletter,
} from "@/lib/site/newsletter/newsletter.functions";
import { NewsletterAccountState } from "@/lib/site/newsletter/newsletter-types";
import {
  NewsletterSettingsMessage,
  newsletterSettingsMessageOf,
} from "@/lib/site/shop/account/account-newsletter-choice";

const SectionState = { Loading: "loading", Ready: "ready", Failed: "failed" } as const;
type SectionState = (typeof SectionState)[keyof typeof SectionState];

export function SettingsNewsletter() {
  const texts = useShopTexts().newsletterAccount;
  const noteId = useId();
  const [state, setState] = useState<SectionState>(SectionState.Loading);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setState(SectionState.Loading);
    try {
      const outcome = await getAccountNewsletter();
      if (!mounted.current) return;
      if (outcome.status === NewsletterAccountState.SignedOut) {
        setState(SectionState.Failed);
        return;
      }
      setOn(outcome.status === NewsletterAccountState.On);
      setState(SectionState.Ready);
    } catch {
      if (mounted.current) setState(SectionState.Failed);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const change = async (next: boolean) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setStatus(null);
    setError(null);
    try {
      const outcome = await setAccountNewsletter({ data: { on: next } });
      const message = newsletterSettingsMessageOf(outcome.status);
      if (!mounted.current) return;
      if (message === NewsletterSettingsMessage.Saved) {
        setOn(next);
        setStatus(next ? texts.savedOn : texts.savedOff);
      } else {
        setError(
          message === NewsletterSettingsMessage.RateLimited ? texts.rateLimited : texts.failed,
        );
      }
    } catch {
      if (mounted.current) setError(texts.failed);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <AccountCard title={texts.heading} icon={Newspaper} index={2}>
      {state === SectionState.Loading ? <SettingsNewsletterSkeleton /> : null}
      {state === SectionState.Failed ? (
        <div className="flex flex-col gap-2 sm:items-start">
          <AccountMessage message={texts.loadFailed} kind={AccountMessageKind.Error} />
          <button type="button" onClick={() => void load()} className={shopSecondaryButtonClass}>
            {texts.retry}
          </button>
        </div>
      ) : null}
      {state === SectionState.Ready ? (
        <>
          <div aria-busy={busy}>
            <NewsletterConsentField
              checked={on}
              disabled={busy}
              describedBy={noteId}
              onCheckedChange={(next) => void change(next)}
            />
          </div>
          <p id={noteId} className="text-sm text-tinta-suave">
            {texts.unsubscribeNote}
          </p>
          <AccountMessage message={status} />
          <AccountMessage message={error} kind={AccountMessageKind.Error} />
        </>
      ) : null}
    </AccountCard>
  );
}
