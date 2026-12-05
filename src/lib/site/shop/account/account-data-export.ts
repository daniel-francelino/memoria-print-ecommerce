import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_MIN_MS,
  runAccountSession,
  withFloor,
  withinLimits,
  type AccountCaller,
  type AccountDeps,
} from "@/lib/site/shop/account/account";
import {
  ACCOUNT_DATA_EXPORT_ERROR_MESSAGE,
  AccountDataExportFailure,
  DATA_EXPORT_INDENT,
  accountDataExportAnswerSchema,
  accountDataExportFilename,
  type AccountDataExportOutcome,
} from "@/lib/site/shop/account/account-data-export-types";
import {
  ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
  AccountActionReason,
  AccountStatus,
} from "@/lib/site/shop/account/account-types";

export const DATA_EXPORT_SCOPE = "acct-export";
export const DATA_EXPORT_PER_IP_HOUR = 5;
export const DATA_EXPORT_PER_ACCOUNT_HOUR = 5;

const refused = (): AccountDataExportOutcome => ({
  ok: false,
  reason: AccountActionReason.Generic,
  message: ACCOUNT_DATA_EXPORT_ERROR_MESSAGE,
});

const stepUpRequired = (): AccountDataExportOutcome => ({
  ok: false,
  reason: AccountActionReason.StepUpRequired,
  message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
});

export const runAccountDataExport = (
  deps: AccountDeps,
  caller: AccountCaller,
  token: string | null,
): Promise<AccountDataExportOutcome> =>
  withFloor(
    deps,
    async () => {
      if (!token) return refused();
      const tokenHash = await deps.tokenHash(token);
      const { view } = await runAccountSession(deps, token);
      if (!view.signedIn) return refused();
      if (!view.stepUpActive) return stepUpRequired();
      if (
        !(await withinLimits(
          deps,
          DATA_EXPORT_SCOPE,
          caller,
          view.email,
          DATA_EXPORT_PER_IP_HOUR,
          DATA_EXPORT_PER_ACCOUNT_HOUR,
        ))
      ) {
        deps.fail(AccountDataExportFailure.RateLimited);
        return refused();
      }
      try {
        const parsed = accountDataExportAnswerSchema.safeParse(
          await deps.rpc(ServiceRpc.CustomerDataExport, { p_token_hash: tokenHash }),
        );
        if (!parsed.success) {
          deps.fail(AccountDataExportFailure.InvalidShape);
          return refused();
        }
        if (parsed.data.status === AccountStatus.StepUpRequired) return stepUpRequired();
        if (parsed.data.status !== AccountStatus.Ok) return refused();
        return {
          ok: true,
          filename: accountDataExportFilename(deps.now()),
          content: JSON.stringify(parsed.data.export, null, DATA_EXPORT_INDENT),
        };
      } catch {
        deps.fail(AccountDataExportFailure.Failed);
        return refused();
      }
    },
    ACCOUNT_MIN_MS,
  );
