import { useEffect, useRef, useState, type FormEvent } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { LegalLink } from "@/components/site/shop/legal-link";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { LegalPage } from "@/lib/shared/legal-paths";
import {
  WAITLIST_CONSENT_TEXT,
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
  useBusyFocusReturn(busy);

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
    <form onSubmit={submit} aria-busy={busy} className="flex flex-col gap-4" noValidate>
      <h3 className="font-display text-xl text-tinta">{texts.title}</h3>
      <p className="text-sm text-tinta-suave">{texts.lead}</p>
      <FieldGroup
        legend={texts.title}
        hideLegend
        disabled={busy}
        bodyClassName="flex flex-col gap-4"
      >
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
            {WAITLIST_CONSENT_TEXT} <LegalLink page={LegalPage.Privacy}>{texts.policy}</LegalLink>
          </Label>
        </div>
        {outcome ? (
          <p id={OUTCOME_ID} role="alert" className="text-sm text-terracota-escura">
            {outcome.message}
          </p>
        ) : null}
        <Button
          type="submit"
          disabled={!ready}
          aria-describedby={ready ? undefined : SUBMIT_HINT_ID}
        >
          {busy ? <BusySpinner /> : null}
          {busy ? texts.sending : texts.submit}
        </Button>
        {ready ? null : (
          <p id={SUBMIT_HINT_ID} className="text-sm text-tinta-suave">
            {texts.disabledReason}
          </p>
        )}
      </FieldGroup>
    </form>
  );
}
