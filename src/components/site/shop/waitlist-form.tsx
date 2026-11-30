import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  WAITLIST_CONSENT_TEXT,
  WAITLIST_POLICY_LABEL,
  WAITLIST_POLICY_URL,
  waitlistJoinSchema,
  type WaitlistJoin,
  type WaitlistOutcome,
} from "@/lib/site/shop/waitlist-types";

const TITLE = "A loja ainda não chegou ao seu país";
const LEAD = "Deixe seu e-mail e avisamos quando for a hora de receber seus prints.";
const EMAIL_LABEL = "Seu e-mail";
const SUBMIT_LABEL = "Quero receber o aviso";
const SENDING_LABEL = "Enviando…";
const EMAIL_INVALID_MESSAGE = "Confira o e-mail: ele precisa ter o formato nome@exemplo.com.";
const DISABLED_REASON = "Marque o aceite e preencha o e-mail para continuar.";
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
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<WaitlistOutcome | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);

  const emailValid = waitlistJoinSchema.shape.email.safeParse(email).success;
  const emailError = touched && !emailValid ? EMAIL_INVALID_MESSAGE : null;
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
      <h3 className="font-display text-xl text-tinta">{TITLE}</h3>
      <p className="text-sm text-tinta-suave">{LEAD}</p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="waitlist-email">{EMAIL_LABEL}</Label>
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
          <p id={EMAIL_ERROR_ID} className="text-sm text-terracota">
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
          <a href={WAITLIST_POLICY_URL} className="underline">
            {WAITLIST_POLICY_LABEL}
          </a>
        </Label>
      </div>
      {outcome ? (
        <p id={OUTCOME_ID} role="alert" className="text-sm text-terracota">
          {outcome.message}
        </p>
      ) : null}
      <Button type="submit" disabled={!ready} aria-describedby={ready ? undefined : SUBMIT_HINT_ID}>
        {busy ? SENDING_LABEL : SUBMIT_LABEL}
      </Button>
      {ready ? null : (
        <p id={SUBMIT_HINT_ID} className="text-sm text-tinta-suave">
          {DISABLED_REASON}
        </p>
      )}
    </form>
  );
}
