import { useId, useState, type FormEvent } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopControlClass, shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { Label } from "@/components/shared/ui/label";
import { siteButtonClass } from "@/lib/site/button-class";
import { updateAccountPreferences } from "@/lib/site/shop/account/account-orders.functions";
import { PREFERENCE_LOCALES, preferenceLocaleOf } from "@/lib/site/shop/account/account-settings";

export function SettingsLanguageForm({
  locale,
  version,
}: {
  locale: string | null;
  version: number;
}) {
  const texts = useShopTexts().account.settings.language;
  const headingId = useId();
  const fieldId = useId();
  const [value, setValue] = useState(preferenceLocaleOf(locale));
  const [currentVersion, setCurrentVersion] = useState(version);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus(null);
    setError(null);
    setConflict(false);
    try {
      const outcome = await updateAccountPreferences({
        data: { locale: value, version: currentVersion },
      });
      if (outcome.ok) {
        setCurrentVersion(outcome.version);
        setStatus(texts.saved);
      } else if (outcome.conflict) {
        setConflict(true);
        setError(texts.conflict);
      } else {
        setError(texts.failed);
      }
    } catch {
      setError(texts.failed);
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 border-t border-borda pt-6">
      <h2 id={headingId} className="font-display text-2xl text-tinta">
        {texts.heading}
      </h2>
      <form method="post" onSubmit={submit} className="flex flex-col gap-4 sm:max-w-sm">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId}>{texts.label}</Label>
          <select
            id={fieldId}
            name="locale"
            value={value}
            onChange={(event) => setValue(preferenceLocaleOf(event.target.value))}
            className={shopControlClass}
          >
            {PREFERENCE_LOCALES.map((option) => (
              <option key={option} value={option}>
                {texts.options[option]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={busy || conflict} className={siteButtonClass("md")}>
          {busy ? texts.saving : texts.save}
        </button>
      </form>
      <AccountMessage message={status} />
      <AccountMessage message={error} kind={AccountMessageKind.Error} />
      {conflict ? (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={shopSecondaryButtonClass}
        >
          {texts.reload}
        </button>
      ) : null}
    </section>
  );
}
