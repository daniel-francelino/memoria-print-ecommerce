import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, UserRound } from "lucide-react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { AccountCard } from "@/components/site/shop/account/account-card";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { ShopPhoneField } from "@/components/site/shop/shop-phone-field";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  PROFILE_FIELD_ORDER,
  ProfileField,
  ProfileIssue,
  applyProfileOutcome,
  initialProfileValues,
  isProfileDirty,
  parseProfileForm,
  type ProfileErrors,
  type ProfileFormValues,
} from "@/lib/site/shop/account/account-profile-form";
import { saveAccountProfile } from "@/lib/site/shop/account/account-profile.functions";
import {
  AccountProfileFailureKind,
  PROFILE_NAME_MAX,
  type AccountProfile,
  type AccountProfileOutcome,
} from "@/lib/site/shop/account/account-profile-types";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";

const SESSION_STALE_MS = 5 * 60 * 1000;

type SignedInView = Extract<AccountSessionView, { signedIn: true }>;

const profileOf = (view: SignedInView): AccountProfile => ({
  firstName: view.firstName,
  lastName: view.lastName,
  phone: view.phone,
  phoneCountry: view.phoneCountry,
});

const focusFirstInvalid = (form: HTMLFormElement | null, errors: ProfileErrors) => {
  const first = PROFILE_FIELD_ORDER.find((field) => errors[field]);
  if (!first) return false;
  form?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  return true;
};

const FormStatus = { Idle: "idle", Saved: "saved", Failed: "failed" } as const;
type FormStatus = (typeof FormStatus)[keyof typeof FormStatus];

export function SettingsProfile({ fallback }: { fallback: SignedInView }) {
  const texts = useShopTexts().account.settings.profile;
  const queryClient = useQueryClient();
  const { market } = useSelectedMarket();
  const marketCountry = market?.countryCode ?? null;
  const query = useQuery({
    queryKey: [QueryKey.AccountSession],
    queryFn: () => getAccountSession(),
    staleTime: SESSION_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const view: SignedInView = query.data?.signedIn === true ? query.data : fallback;
  const { firstName, lastName, phone, phoneCountry } = view;
  const saved = useMemo<AccountProfile>(
    () => ({ firstName, lastName, phone, phoneCountry }),
    [firstName, lastName, phone, phoneCountry],
  );

  const [values, setValues] = useState<ProfileFormValues>(() =>
    initialProfileValues(saved, marketCountry),
  );
  const [baseline, setBaseline] = useState<AccountProfile>(saved);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<FormStatus>(FormStatus.Idle);
  const [failure, setFailure] = useState<AccountProfileFailureKind | null>(null);
  const [reloading, setReloading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const savedRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const running = useRef(false);
  const countryTouched = useRef(false);
  const mounted = useRef(true);
  useBusyFocusReturn(busy);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const replaceForm = useCallback(
    (profile: AccountProfile) => {
      countryTouched.current = false;
      setBaseline(profile);
      setValues(initialProfileValues(profile, marketCountry));
      setShowErrors(false);
    },
    [marketCountry],
  );

  useEffect(() => {
    if (
      saved.firstName === baseline.firstName &&
      saved.lastName === baseline.lastName &&
      saved.phone === baseline.phone &&
      saved.phoneCountry === baseline.phoneCountry
    ) {
      return;
    }
    replaceForm(saved);
    setStatus(FormStatus.Idle);
    setFailure(null);
  }, [saved, baseline, replaceForm]);

  useEffect(() => {
    if (countryTouched.current || baseline.phoneCountry !== null) return;
    setValues((current) =>
      current.national === ""
        ? initialProfileValues(
            {
              firstName: current.firstName,
              lastName: current.lastName,
              phone: null,
              phoneCountry: null,
            },
            marketCountry,
          )
        : current,
    );
  }, [marketCountry, baseline.phoneCountry]);

  const dirty = isProfileDirty(values, baseline);
  const parsed = parseProfileForm(values, view.version);
  const errors = showErrors && !parsed.ok ? parsed.errors : {};

  const issueText = (issue: ProfileIssue | undefined) => {
    if (issue === ProfileIssue.NameTooLong) return texts.nameTooLong(PROFILE_NAME_MAX);
    if (issue === ProfileIssue.NameInvalid) return texts.nameInvalid;
    if (issue === ProfileIssue.PhoneInvalid) return texts.phoneInvalid;
    return undefined;
  };

  const edit = (next: ProfileFormValues) => {
    setValues(next);
    setStatus(FormStatus.Idle);
  };

  const applyOutcome = (outcome: AccountProfileOutcome) => {
    if (outcome.ok) {
      queryClient.setQueryData<AccountSessionView>([QueryKey.AccountSession], (current) =>
        applyProfileOutcome(current, outcome),
      );
      replaceForm(outcome.profile);
      setFailure(null);
      setStatus(FormStatus.Saved);
      return;
    }
    setStatus(FormStatus.Failed);
    setFailure(outcome.kind);
  };

  const rejectForm = (found: ProfileErrors) => {
    setShowErrors(true);
    if (focusFirstInvalid(formRef.current, found)) return;
    setStatus(FormStatus.Failed);
    setFailure(AccountProfileFailureKind.Generic);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (running.current || !dirty) return;
    if (!parsed.ok) {
      rejectForm(parsed.errors);
      return;
    }
    running.current = true;
    setBusy(true);
    setStatus(FormStatus.Idle);
    setFailure(null);
    try {
      const outcome = await saveAccountProfile({ data: parsed.input });
      if (mounted.current) applyOutcome(outcome);
    } catch {
      if (mounted.current) {
        setStatus(FormStatus.Failed);
        setFailure(AccountProfileFailureKind.Generic);
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const reload = async () => {
    setReloading(true);
    try {
      const result = await query.refetch();
      const fresh = result.status === "success" ? result.data : undefined;
      if (mounted.current && fresh?.signedIn === true) {
        replaceForm(profileOf(fresh));
        setFailure(null);
        setStatus(FormStatus.Idle);
      }
    } finally {
      if (mounted.current) setReloading(false);
    }
  };

  const conflict = failure === AccountProfileFailureKind.Conflict;

  useEffect(() => {
    if (busy) return;
    if (status === FormStatus.Saved) savedRef.current?.focus();
    if (status === FormStatus.Failed) errorRef.current?.focus();
  }, [busy, status]);

  const failureText = conflict ? texts.conflict : texts.failed;

  return (
    <AccountCard title={texts.heading} icon={UserRound} index={0}>
      <form
        ref={formRef}
        method="post"
        noValidate
        onSubmit={(event) => void submit(event)}
        aria-busy={busy}
        className="flex min-w-0 flex-col gap-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <CheckoutField
            name={ProfileField.FirstName}
            label={texts.firstName}
            value={values.firstName}
            onChange={(event) => edit({ ...values, firstName: event.target.value })}
            onBlur={() => setShowErrors(true)}
            maxLength={PROFILE_NAME_MAX}
            autoComplete="given-name"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="next"
            disabled={busy}
            error={issueText(errors[ProfileField.FirstName])}
          />
          <CheckoutField
            name={ProfileField.LastName}
            label={texts.lastName}
            value={values.lastName}
            onChange={(event) => edit({ ...values, lastName: event.target.value })}
            onBlur={() => setShowErrors(true)}
            maxLength={PROFILE_NAME_MAX}
            autoComplete="family-name"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="next"
            disabled={busy}
            error={issueText(errors[ProfileField.LastName])}
          />
        </div>
        <ShopPhoneField
          name={ProfileField.Phone}
          label={texts.phone}
          countryLabel={texts.phoneCountry}
          country={values.country}
          value={values.national}
          onChange={(next) => {
            if (next.country !== values.country) countryTouched.current = true;
            edit({ ...values, country: next.country, national: next.national });
          }}
          onBlur={() => setShowErrors(true)}
          disabled={busy}
          error={issueText(errors[ProfileField.Phone])}
        />
        <AccountMessage
          message={status === FormStatus.Saved ? texts.saved : null}
          focusRef={savedRef}
        />
        <div className="flex flex-col gap-2 sm:items-start">
          <AccountMessage
            message={status === FormStatus.Failed ? failureText : null}
            kind={AccountMessageKind.Error}
            focusRef={errorRef}
          />
          {status === FormStatus.Failed && conflict ? (
            <button
              type="button"
              disabled={reloading}
              onClick={() => void reload()}
              className={cn(shopSecondaryButtonClass, shopButtonContentClass, "w-full sm:w-auto")}
            >
              {texts.reload}
            </button>
          ) : null}
        </div>
        <div className="flex sm:justify-end">
          <button
            type="submit"
            disabled={busy || !dirty || conflict}
            className={cn(siteButtonClass("md", shopButtonContentClass), "w-full sm:w-auto")}
          >
            {busy ? <BusySpinner /> : <Check className={shopButtonIconClass} aria-hidden />}
            {texts.save}
          </button>
        </div>
      </form>
    </AccountCard>
  );
}
