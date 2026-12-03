import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { DataExportPanel } from "@/components/site/shop/account/data-export-panel";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { SupportLink } from "@/components/site/shop/support-link";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ACCOUNT_ADDRESSES_PATH, accountHref } from "@/lib/site/shop/account/account-paths";
import {
  ACCOUNT_SETTINGS_DELETE_PATH,
  ACCOUNT_SETTINGS_EMAIL_PATH,
  ACCOUNT_SETTINGS_SESSIONS_PATH,
} from "@/lib/site/shop/account/account-settings";
import { SupportCategory } from "@/lib/site/support/support-types";

export function SettingsMoreLinks({ email }: { email: string }) {
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.settings.more;
  const dataRequest = shopTexts.dataRequest;
  const addressesLabel = shopTexts.addresses.navLabel;
  const headingId = useId();
  const items = [
    { label: addressesLabel, href: ACCOUNT_ADDRESSES_PATH },
    { label: texts.email, href: ACCOUNT_SETTINGS_EMAIL_PATH },
    { label: texts.sessions, href: ACCOUNT_SETTINGS_SESSIONS_PATH },
    { label: texts.erase, href: ACCOUNT_SETTINGS_DELETE_PATH },
  ];

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 border-t border-borda pt-6">
      <h2 id={headingId} className="font-display text-2xl text-tinta">
        {texts.heading}
      </h2>
      <p className="break-all text-sm text-tinta-suave">{email}</p>
      <ul className="flex flex-col divide-y divide-borda">
        {items.map((item) => (
          <li key={item.href} className="py-1">
            <a href={accountHref(item.href)} className={shopLinkClass}>
              {item.label}
            </a>
          </li>
        ))}
        <li className="py-1">
          <SupportLink />
        </li>
      </ul>
      <DataExportPanel />
      <div className="flex flex-col gap-1 pt-4">
        <h3 className="font-display text-xl text-tinta">{dataRequest.heading}</h3>
        <p className="text-sm text-tinta-suave">{dataRequest.body}</p>
        <Link
          to="/account/support/new"
          search={{ category: SupportCategory.DataRequest }}
          className={shopLinkClass}
        >
          {dataRequest.link}
        </Link>
        <p className="text-sm text-tinta-suave">{dataRequest.eraseHint}</p>
        <a href={accountHref(ACCOUNT_SETTINGS_DELETE_PATH)} className={shopLinkClass}>
          {texts.erase}
        </a>
      </div>
    </section>
  );
}
