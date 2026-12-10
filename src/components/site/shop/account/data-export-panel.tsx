import { useRouter } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import { AccountMessageKind } from "@/components/site/shop/account-message";
import { ReservedMessage } from "@/components/site/shop/account/reserved-message";
import { AccountSettingRow } from "@/components/site/shop/account/account-setting-row";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { shopActionButtonClass, shopButtonIconClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { exportAccountData } from "@/lib/site/shop/account/account-data-export.functions";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import { AccountActionReason } from "@/lib/site/shop/account/account-types";

const EXPORT_MIME = "application/json";
const REVOKE_DELAY_MS = 30_000;

const download = (filename: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: EXPORT_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};

export function DataExportPanel() {
  const lang = useShopLanguage();
  const copy = useShopTexts().dataExport;
  const router = useRouter();
  const { busy, error, run } = useAccountRun();
  const [done, setDone] = useState(false);

  const start = () =>
    run(async () => {
      setDone(false);
      const result = await exportAccountData();
      if (result.ok) {
        download(result.filename, result.content);
        setDone(true);
        return null;
      }
      if (result.reason === AccountActionReason.StepUpRequired) {
        await router.navigate({ href: stepUpHref(lang, accountPath(lang, AccountRoute.Settings)) });
        return null;
      }
      return copy.error;
    });

  return (
    <AccountSettingRow
      icon={Download}
      label={copy.heading}
      description={copy.body}
      action={
        <button
          type="button"
          onClick={() => void start()}
          disabled={busy}
          aria-busy={busy}
          className={shopActionButtonClass}
        >
          <Download className={shopButtonIconClass} aria-hidden />
          {busy ? copy.busy : copy.button}
        </button>
      }
    >
      <ReservedMessage
        message={error ?? (done ? copy.done : null)}
        kind={error ? AccountMessageKind.Error : AccountMessageKind.Info}
      />
    </AccountSettingRow>
  );
}
