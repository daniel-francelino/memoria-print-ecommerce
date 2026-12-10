import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { DataExportPanel } from "@/components/site/shop/account/data-export-panel";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { SupportLink } from "@/components/site/shop/support-link";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { SupportCategory } from "@/lib/site/support/support-types";

export function SettingsMoreLinks({ email }: { email: string }) {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.settings.more;
  const dataRequest = shopTexts.dataRequest;
  const dataHeadingId = useId();
  const securityHeadingId = useId();
  const addressesHeadingId = useId();

  return (
    <>
      <section
        aria-labelledby={addressesHeadingId}
        className="flex flex-col items-start gap-2 border-t border-borda pt-6"
      >
        <h2 id={addressesHeadingId} className="font-display text-2xl text-tinta">
          {texts.addressesHeading}
        </h2>
        <Link
          to="/$lang/account/addresses"
          params={{ lang }}
          className={`${shopLinkClass} inline-flex min-h-11 items-center`}
        >
          {texts.addressesLink}
        </Link>
      </section>
      <section
        aria-labelledby={dataHeadingId}
        className="flex flex-col gap-2 border-t border-borda pt-6"
      >
        <h2 id={dataHeadingId} className="font-display text-2xl text-tinta">
          {dataRequest.heading}
        </h2>
        <DataExportPanel />
        <div className="flex flex-col items-start gap-1 pt-4">
          <h3 className="font-display text-xl text-tinta">{dataRequest.requestHeading}</h3>
          <p className="text-sm text-tinta-suave">{dataRequest.body}</p>
          <Link
            to="/$lang/account/support/new"
            params={{ lang }}
            search={{ category: SupportCategory.DataRequest }}
            className={shopLinkClass}
          >
            {dataRequest.link}
          </Link>
          <p className="pt-2 text-sm text-tinta-suave">{dataRequest.eraseHint}</p>
          <Link to="/$lang/account/settings/delete" params={{ lang }} className={shopLinkClass}>
            {texts.erase}
          </Link>
        </div>
      </section>
      <section
        aria-labelledby={securityHeadingId}
        className="flex flex-col gap-2 border-t border-borda pt-6"
      >
        <h2 id={securityHeadingId} className="font-display text-2xl text-tinta">
          {texts.heading}
        </h2>
        <p className="break-all text-sm text-tinta-suave">{email}</p>
        <ul className="flex flex-col divide-y divide-borda">
          <li className="py-1">
            <Link to="/$lang/account/settings/email" params={{ lang }} className={shopLinkClass}>
              {texts.email}
            </Link>
          </li>
          <li className="py-1">
            <Link to="/$lang/account/settings/sessions" params={{ lang }} className={shopLinkClass}>
              {texts.sessions}
            </Link>
          </li>
          <li className="py-1">
            <SupportLink />
          </li>
        </ul>
      </section>
    </>
  );
}
