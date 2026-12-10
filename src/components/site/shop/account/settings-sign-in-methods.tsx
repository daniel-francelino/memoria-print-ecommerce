import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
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
import { KeyRound, Link2, Mail, Unlink } from "lucide-react";
import { AccountCard } from "@/components/site/shop/account/account-card";
import { AccountSettingRow } from "@/components/site/shop/account/account-setting-row";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopActionButtonClass, shopButtonIconClass } from "@/components/site/shop/shop-styles";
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
    <AccountCard title={rows.heading} icon={KeyRound} index={0} className="xl:col-span-2">
      <div className="flex flex-col">
        <AccountSettingRow icon={Mail} label={rows.code} state={rows.codeState} />
        <AccountSettingRow
          icon={KeyRound}
          label={rows.password}
          state={methods.password ? rows.passwordSet : rows.passwordNotSet}
          action={
            <Link
              to="/$lang/account/reset-password"
              params={{ lang }}
              className={shopActionButtonClass}
            >
              <KeyRound className={shopButtonIconClass} aria-hidden />
              {methods.password ? rows.changePassword : rows.setPassword}
            </Link>
          }
        />
        <AccountSettingRow
          icon={Link2}
          label={rows.google}
          state={methods.google ? rows.googleLinked : rows.googleNotLinked}
          action={
            methods.google ? (
              <button
                type="button"
                onClick={askUnlink}
                disabled={busy}
                className={shopActionButtonClass}
              >
                <Unlink className={shopButtonIconClass} aria-hidden />
                {rows.unlink}
              </button>
            ) : googleAvailable ? (
              <button
                type="button"
                onClick={() => void linkGoogle()}
                disabled={busy}
                className={shopActionButtonClass}
              >
                <Link2 className={shopButtonIconClass} aria-hidden />
                {rows.linkGoogle}
              </button>
            ) : null
          }
        />
      </div>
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
    </AccountCard>
  );
}
