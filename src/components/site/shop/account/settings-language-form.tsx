import { useId, useState, type FormEvent } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { Check, Languages } from "lucide-react";
import { AccountCard } from "@/components/site/shop/account/account-card";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { cn } from "@/lib/shared/utils";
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
  const formId = useId();
  const fieldId = useId();
  const [value, setValue] = useState(preferenceLocaleOf(locale));
  const [savedValue, setSavedValue] = useState(value);
  const [currentVersion, setCurrentVersion] = useState(version);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  useBusyFocusReturn(busy);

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
        setSavedValue(value);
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

  const unchanged = value === savedValue;

  return (
    <AccountCard
      title={texts.heading}
      icon={Languages}
      index={1}
      footer={
        <button
          type="submit"
          form={formId}
          disabled={busy || conflict || unchanged}
          className={cn(siteButtonClass("md", shopButtonContentClass), "w-full sm:w-auto")}
        >
          {busy ? <BusySpinner /> : <Check className={shopButtonIconClass} aria-hidden />}
          {busy ? texts.saving : texts.save}
        </button>
      }
    >
      <form
        id={formId}
        method="post"
        onSubmit={submit}
        aria-busy={busy}
        className="flex flex-col gap-2 sm:max-w-xs"
      >
        <FieldGroup
          legend={texts.heading}
          hideLegend
          disabled={busy}
          bodyClassName="flex flex-col gap-2"
        >
          <Label htmlFor={fieldId}>{texts.label}</Label>
          <Select value={value} onValueChange={(next) => setValue(preferenceLocaleOf(next))}>
            <SelectTrigger
              id={fieldId}
              className="h-11 rounded-md border-borda bg-areia-clara px-3 text-base text-tinta focus:ring-2"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-borda bg-areia-clara">
              {PREFERENCE_LOCALES.map((option) => (
                <SelectItem key={option} value={option}>
                  {texts.options[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldGroup>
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
    </AccountCard>
  );
}
