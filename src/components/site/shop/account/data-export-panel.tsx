import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { AccountMessageKind } from "@/components/site/shop/account-message";
import { ReservedMessage } from "@/components/site/shop/account/reserved-message";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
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
  const headingId = useId();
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
    <section aria-labelledby={headingId} className="flex flex-col gap-2 pt-4">
      <h3 id={headingId} className="font-display text-xl text-tinta">
        {copy.heading}
      </h3>
      <p className="text-sm text-tinta-suave">{copy.body}</p>
      <div className="flex items-start">
        <button
          type="button"
          onClick={() => void start()}
          disabled={busy}
          className={siteButtonClass("md")}
        >
          {busy ? copy.busy : copy.button}
        </button>
      </div>
      <ReservedMessage
        message={error ?? (done ? copy.done : null)}
        kind={error ? AccountMessageKind.Error : AccountMessageKind.Info}
      />
    </section>
  );
}
