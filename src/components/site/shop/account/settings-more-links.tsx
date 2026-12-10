import { Link } from "@tanstack/react-router";
import { Database, FileText, Mail, MapPin, Monitor, ShieldCheck, Trash2 } from "lucide-react";
import { AccountCard, AccountCardTone } from "@/components/site/shop/account/account-card";
import { AccountSettingRow } from "@/components/site/shop/account/account-setting-row";
import { DataExportPanel } from "@/components/site/shop/account/data-export-panel";
import {
  shopActionButtonClass,
  shopButtonIconClass,
  shopGhostButtonClass,
} from "@/components/site/shop/shop-styles";
import { SupportLink } from "@/components/site/shop/support-link";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { SupportCategory } from "@/lib/site/support/support-types";

export function SettingsMoreLinks({ email }: { email: string }) {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const settings = shopTexts.account.settings;
  const texts = settings.more;
  const dataRequest = shopTexts.dataRequest;

  return (
    <>
      <AccountCard title={dataRequest.heading} icon={Database} index={3}>
        <div className="flex flex-col">
          <DataExportPanel />
          <AccountSettingRow
            icon={FileText}
            label={dataRequest.requestHeading}
            description={dataRequest.body}
            action={
              <Link
                to="/$lang/account/support/new"
                params={{ lang }}
                search={{ category: SupportCategory.DataRequest }}
                className={shopActionButtonClass}
              >
                {dataRequest.link}
              </Link>
            }
          />
        </div>
      </AccountCard>
      <AccountCard title={texts.heading} icon={ShieldCheck} index={4}>
        <div className="flex flex-col">
          <AccountSettingRow
            icon={MapPin}
            label={texts.addressesHeading}
            action={
              <Link
                to="/$lang/account/addresses"
                params={{ lang }}
                className={shopActionButtonClass}
              >
                {texts.addressesLink}
              </Link>
            }
          />
          <AccountSettingRow
            icon={Mail}
            label={shopTexts.account.email}
            state={email}
            action={
              <Link
                to="/$lang/account/settings/email"
                params={{ lang }}
                className={shopActionButtonClass}
              >
                {texts.email}
              </Link>
            }
          />
          <AccountSettingRow
            icon={Monitor}
            label={texts.sessions}
            action={
              <Link
                to="/$lang/account/settings/sessions"
                params={{ lang }}
                className={shopActionButtonClass}
              >
                {settings.manage}
              </Link>
            }
          />
          <div className="pt-4">
            <SupportLink />
          </div>
        </div>
      </AccountCard>
      <AccountCard
        title={settings.danger.heading}
        icon={Trash2}
        tone={AccountCardTone.Danger}
        index={5}
      >
        <p className="max-w-prose text-sm text-tinta-suave">{settings.danger.body}</p>
        <Link
          to="/$lang/account/settings/delete"
          params={{ lang }}
          className={cn(shopGhostButtonClass, "gap-2 self-start text-terracota-escura")}
        >
          <Trash2 className={shopButtonIconClass} aria-hidden />
          {texts.erase}
        </Link>
      </AccountCard>
    </>
  );
}
