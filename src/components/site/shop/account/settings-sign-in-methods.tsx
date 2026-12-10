import { Link, useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/shared/ui/alert-dialog";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopLinkClass, shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { removeCredential } from "@/lib/site/shop/account/account.functions";
import { startGoogleAuth } from "@/lib/site/shop/account/account-google.functions";
import { rememberLanguage } from "@/lib/shared/language";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import {
  GOOGLE_LINK_INTENT,
  SettingsStepUpAction,
  needsStepUp,
  stepUpActionOf,
  type SignInMethods,
} from "@/lib/site/shop/account/account-settings";
import { AccountActionReason, AccountCredentialKind } from "@/lib/site/shop/account/account-types";
import { cn } from "@/lib/shared/utils";

const ROW_CLASS = "flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between";

export function SettingsSignInMethods({
  methods,
  stepUpActive,
  googleAvailable,
  notice,
}: {
  methods: SignInMethods;
  stepUpActive: boolean;
  googleAvailable: boolean;
  notice: string | null;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account.settings;
  const headingId = useId();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<string | null>(notice);
  const [error, setError] = useState<string | null>(null);

  const goToStepUp = () => {
    window.location.assign(stepUpHref(lang, accountPath(lang, AccountRoute.Settings)));
  };

  const linkGoogle = async () => {
    if (busy) return;
    if (stepUpActionOf(stepUpActive) === SettingsStepUpAction.StepUp) {
      goToStepUp();
      return;
    }
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      rememberLanguage(lang);
      const result = await startGoogleAuth({ data: { intent: GOOGLE_LINK_INTENT } });
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      if (result.reason === AccountActionReason.StepUpRequired) {
        goToStepUp();
        return;
      }
      setError(texts.failed);
    } catch {
      setError(texts.failed);
    }
    setBusy(false);
  };

  const askUnlink = () => {
    if (busy) return;
    if (stepUpActionOf(stepUpActive) === SettingsStepUpAction.StepUp) {
      goToStepUp();
      return;
    }
    setConfirming(true);
  };

  const unlinkGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const outcome = await removeCredential({ data: { kind: AccountCredentialKind.OauthGoogle } });
      if (needsStepUp(outcome)) {
        goToStepUp();
        return;
      }
      if (outcome.ok) {
        setStatus(texts.unlinkedNotice);
        await router.invalidate();
      } else {
        setError(texts.failed);
      }
    } catch {
      setError(texts.failed);
    }
    setBusy(false);
  };

  const rows = texts.methods;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 border-t border-borda pt-6">
      <h2 id={headingId} className="font-display text-2xl text-tinta">
        {rows.heading}
      </h2>
      <ul className="flex flex-col divide-y divide-borda">
        <li className={ROW_CLASS}>
          <span className="flex flex-col">
            <span className="text-tinta">{rows.code}</span>
            <span className="text-sm text-tinta-suave">{rows.codeState}</span>
          </span>
        </li>
        <li className={ROW_CLASS}>
          <span className="flex flex-col">
            <span className="text-tinta">{rows.password}</span>
            <span className="text-sm text-tinta-suave">
              {methods.password ? rows.passwordSet : rows.passwordNotSet}
            </span>
          </span>
          <Link to="/$lang/account/reset-password" params={{ lang }} className={shopLinkClass}>
            {methods.password ? rows.changePassword : rows.setPassword}
          </Link>
        </li>
        <li className={ROW_CLASS}>
          <span className="flex flex-col">
            <span className="text-tinta">{rows.google}</span>
            <span className="text-sm text-tinta-suave">
              {methods.google ? rows.googleLinked : rows.googleNotLinked}
            </span>
          </span>
          {methods.google ? (
            <button
              type="button"
              onClick={askUnlink}
              disabled={busy}
              className={cn(shopSecondaryButtonClass, "w-full sm:w-auto")}
            >
              {rows.unlink}
            </button>
          ) : googleAvailable ? (
            <button
              type="button"
              onClick={() => void linkGoogle()}
              disabled={busy}
              className={cn(shopSecondaryButtonClass, "w-full sm:w-auto")}
            >
              {rows.linkGoogle}
            </button>
          ) : null}
        </li>
      </ul>
      {stepUpActive ? null : <p className="text-sm text-tinta-suave">{rows.stepUpHint}</p>}
      <AccountMessage message={status} />
      <AccountMessage message={error} kind={AccountMessageKind.Error} />
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{rows.unlinkTitle}</AlertDialogTitle>
            <AlertDialogDescription>{rows.unlinkBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{rows.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void unlinkGoogle()}>
              {rows.unlinkConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
