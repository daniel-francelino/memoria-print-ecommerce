import { Link, useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessageKind } from "@/components/site/shop/account-message";
import { ReservedMessage } from "@/components/site/shop/account/reserved-message";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import {
  shopAccountCardClass,
  shopButtonContentClass,
  shopButtonIconClass,
  shopLinkClass,
  shopRadioClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { signInHref, stepUpHref } from "@/lib/site/shop/account/account-area";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import { eraseAccount } from "@/lib/site/shop/account/account-erase.functions";
import { AccountQuery } from "@/lib/site/shop/account/account-settings-paths";
import {
  AccountActionReason,
  type AccountSessionView,
} from "@/lib/site/shop/account/account-types";

function ErasedNotice() {
  const lang = useShopLanguage();
  const copy = useShopTexts().account.erase;
  const language = useShopLanguage();
  return (
    <AccountShell
      heading={copy.goodbyeHeading}
      lead={copy.goodbyeBody}
      width={AccountShellWidth.Auth}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <a href={signInHref(lang, null)} className={siteButtonClass("md")}>
          {copy.goodbyeSignIn}
        </a>
        <Link to="/$lang/collection" params={{ lang: language }} className={shopLinkClass}>
          {copy.goodbyeShop}
        </Link>
      </div>
    </AccountShell>
  );
}

export function EraseAccountPanel({ stepUpActive }: { stepUpActive: boolean }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const copy = texts.erase;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { busy, error, run } = useAccountRun();
  const confirmId = useId();
  const [confirmed, setConfirmed] = useState(false);
  const [erased, setErased] = useState(false);

  const goStepUp = () =>
    router.navigate({
      href: stepUpHref(lang, accountPath(lang, AccountRoute.Settings, AccountRoute.Delete)),
    });

  const erase = () =>
    run(async () => {
      if (!stepUpActive) {
        await goStepUp();
        return null;
      }
      const result = await eraseAccount({ data: { confirm: true } });
      if (result.ok) {
        const signedOut: AccountSessionView = { signedIn: false };
        queryClient.setQueryData([QueryKey.AccountSession], signedOut);
        queryClient.removeQueries({ queryKey: [QueryKey.AccountOrders] });
        queryClient.removeQueries({ queryKey: [AccountQuery.Sessions] });
        queryClient.removeQueries({ queryKey: [AccountQuery.SecurityEvents] });
        setErased(true);
        return null;
      }
      if (result.reason === AccountActionReason.StepUpRequired) {
        await goStepUp();
        return null;
      }
      return texts.state.body.generic;
    });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!confirmed) return;
    void erase();
  };

  if (erased) return <ErasedNotice />;

  return (
    <AccountShell heading={copy.heading} lead={copy.lead} width={AccountShellWidth.App}>
      <section className={cn(shopAccountCardClass, "flex flex-col gap-2")}>
        <h2 className="font-display text-xl text-tinta">{copy.deletesTitle}</h2>
        <ul className="list-disc pl-5 text-tinta">
          {copy.deletes.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      <section className={cn(shopAccountCardClass, "flex flex-col gap-2")}>
        <h2 className="font-display text-xl text-tinta">{copy.keepsTitle}</h2>
        <ul className="list-disc pl-5 text-tinta">
          {copy.keeps.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="text-sm text-tinta-suave">{copy.reentry}</p>
      </section>
      <form
        method="post"
        onSubmit={submit}
        aria-busy={busy}
        className={cn(shopAccountCardClass, "flex flex-col gap-4 border-terracota-escura/40")}
      >
        <FieldGroup
          legend={copy.heading}
          hideLegend
          disabled={busy}
          bodyClassName="flex flex-col gap-4"
        >
          <label htmlFor={confirmId} className="flex min-h-11 items-start gap-3 text-tinta">
            <input
              id={confirmId}
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className={cn(shopRadioClass, "mt-0.5")}
            />
            <span>{copy.confirm}</span>
          </label>
          <ReservedMessage message={error} kind={AccountMessageKind.Error} />
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <button
              type="submit"
              disabled={busy || !confirmed}
              className={cn(
                siteButtonClass("md", shopButtonContentClass),
                "bg-terracota-escura hover:bg-terracota-escura/90",
              )}
            >
              {busy ? <BusySpinner /> : null}
              {busy ? texts.busy : copy.submit}
            </button>
            <a
              href={accountPath(lang, AccountRoute.Settings)}
              className={cn(shopLinkClass, "gap-1")}
            >
              <ChevronLeft className={shopButtonIconClass} aria-hidden />
              {copy.back}
            </a>
          </div>
        </FieldGroup>
      </form>
    </AccountShell>
  );
}
