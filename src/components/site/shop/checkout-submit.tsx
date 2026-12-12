import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { shopButtonContentClass, shopInlineLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import { LegalPage, localizedLegalPath } from "@/lib/shared/legal-paths";

export function CheckoutSubmit({
  busy,
  disabled,
  showTotal = false,
}: {
  busy: boolean;
  disabled: boolean;
  showTotal?: boolean;
}) {
  const texts = useShopTexts();
  const language = useShopLanguage();
  const notice = texts.checkout.orderNotice;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="submit"
          disabled={disabled}
          className={siteButtonClass("lg", shopButtonContentClass)}
        >
          {busy ? <BusySpinner /> : null}
          {busy ? texts.checkout.sending : texts.checkout.submit}
        </button>
        {showTotal ? (
          <p className="flex items-baseline gap-2 text-sm">
            <span className="font-semibold text-tinta">{texts.summary.total}</span>
            <span className="text-tinta-suave">{texts.summary.totalAtPayment}</span>
          </p>
        ) : null}
      </div>
      <p className="text-sm text-tinta-suave">
        {notice.lead}
        <a
          href={localizedLegalPath(language, LegalPage.Terms)}
          target="_blank"
          rel="noopener noreferrer"
          className={shopInlineLinkClass}
        >
          {notice.terms}
        </a>
        {notice.join}
        <a
          href={localizedLegalPath(language, LegalPage.Privacy)}
          target="_blank"
          rel="noopener noreferrer"
          className={shopInlineLinkClass}
        >
          {notice.privacy}
        </a>
        {notice.end}
      </p>
    </div>
  );
}
