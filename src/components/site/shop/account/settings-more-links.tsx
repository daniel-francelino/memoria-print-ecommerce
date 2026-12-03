import { useId } from "react";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { accountHref } from "@/lib/site/shop/account/account-paths";
import {
  ACCOUNT_SETTINGS_DELETE_PATH,
  ACCOUNT_SETTINGS_EMAIL_PATH,
  ACCOUNT_SETTINGS_SESSIONS_PATH,
} from "@/lib/site/shop/account/account-settings";

export function SettingsMoreLinks({ email }: { email: string }) {
  const texts = useShopTexts().account.settings.more;
  const headingId = useId();
  const items = [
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
      </ul>
    </section>
  );
}
