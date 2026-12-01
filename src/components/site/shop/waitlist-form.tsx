import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  WAITLIST_CONSENT_TEXT,
  WAITLIST_POLICY_URL,
  waitlistJoinSchema,
  type WaitlistJoin,
  type WaitlistOutcome,
} from "@/lib/site/shop/waitlist-types";

const EMAIL_ERROR_ID = "waitlist-email-error";
const SUBMIT_HINT_ID = "waitlist-submit-hint";
const OUTCOME_ID = "waitlist-outcome";

export function WaitlistForm({
  country,
  locale,
  onJoin,
}: {
  country: string;
  locale: string;
  onJoin: (input: WaitlistJoin) => Promise<WaitlistOutcome>;
}) {
  const texts = useShopTexts().waitlist;
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<WaitlistOutcome | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);

  const emailValid = waitlistJoinSchema.shape.email.safeParse(email).success;
  const emailError = touched && !emailValid ? texts.emailInvalid : null;
  const ready = consent && emailValid && !busy;

  useEffect(() => {
    if (outcome?.ok) statusRef.current?.focus();
  }, [outcome]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!ready) return;
    setBusy(true);
    try {
      setOutcome(await onJoin({ email, country, locale, consent: true }));
    } finally {
      setBusy(false);
    }
  };

  if (outcome?.ok) {
    return (
      <p ref={statusRef} tabIndex={-1} role="status" className="text-tinta">
        {outcome.message}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h3 className="font-display text-xl text-tinta">{texts.title}</h3>
      <p className="text-sm text-tinta-suave">{texts.lead}</p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="waitlist-email">{texts.email}</Label>
        <Input
          id="waitlist-email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? EMAIL_ERROR_ID : undefined}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onBlur={() => setTouched(true)}
        />
        {emailError ? (
          <p id={EMAIL_ERROR_ID} className="text-sm text-terracota-escura">
            {emailError}
          </p>
        ) : null}
      </div>
      <div className="flex items-start gap-3">
        <Checkbox
          id="waitlist-consent"
          checked={consent}
          onCheckedChange={(value) => setConsent(value === true)}
        />
        <Label htmlFor="waitlist-consent" className="text-sm font-normal text-tinta-suave">
          {WAITLIST_CONSENT_TEXT}{" "}
          <a href={WAITLIST_POLICY_URL} className={shopLinkClass}>
            {texts.policy}
          </a>
        </Label>
      </div>
      {outcome ? (
        <p id={OUTCOME_ID} role="alert" className="text-sm text-terracota-escura">
          {outcome.message}
        </p>
      ) : null}
      <Button type="submit" disabled={!ready} aria-describedby={ready ? undefined : SUBMIT_HINT_ID}>
        {busy ? texts.sending : texts.submit}
      </Button>
      {ready ? null : (
        <p id={SUBMIT_HINT_ID} className="text-sm text-tinta-suave">
          {texts.disabledReason}
        </p>
      )}
    </form>
  );
}
