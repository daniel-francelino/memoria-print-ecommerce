import { createServerFn } from "@tanstack/react-start";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { runAccountDataExport } from "@/lib/site/shop/account/account-data-export";
import {
  ACCOUNT_DATA_EXPORT_ERROR_MESSAGE,
  type AccountDataExportOutcome,
} from "@/lib/site/shop/account/account-data-export-types";
import { buildDeps, callerOf } from "@/lib/site/shop/account/account-server.server";
import { AccountActionReason } from "@/lib/site/shop/account/account-types";

export const exportAccountData = createServerFn({ method: "POST" }).handler(
  async (): Promise<AccountDataExportOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) {
      return {
        ok: false,
        reason: AccountActionReason.Generic,
        message: ACCOUNT_DATA_EXPORT_ERROR_MESSAGE,
      };
    }
    return runAccountDataExport(buildDeps(), caller, readAccountToken());
  },
);
