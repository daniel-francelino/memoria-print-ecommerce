import { createServerFn } from "@tanstack/react-start";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runConfirmEmailChange,
  runRequestEmailChange,
  confirmEmailChangeSchema,
  requestEmailChangeSchema,
  type EmailChangeRequestOutcome,
} from "@/lib/site/shop/account/account-email-change";
import {
  revokeAccountSessionSchema,
  revokeOtherSessionsSchema,
  runListAccountSessions,
  runListSecurityEvents,
  runRevokeAccountSession,
  runRevokeOtherSessions,
  type AccountSecurityEventItem,
  type AccountSessionItem,
} from "@/lib/site/shop/account/account-sessions";
import {
  ACCOUNT_GENERIC_MESSAGE,
  AccountActionReason,
  type AccountActionOutcome,
} from "@/lib/site/shop/account/account-types";
import {
  buildDeps,
  callerOf,
  finishRotation,
  refused,
} from "@/lib/site/shop/account/account-server.server";

const emptyInput = revokeOtherSessionsSchema;

export const listAccountSessions = createServerFn({ method: "POST" })
  .validator(emptyInput)
  .handler(async (): Promise<AccountSessionItem[]> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return [];
    return runListAccountSessions(buildDeps(), caller, readAccountToken());
  });

export const revokeAccountSession = createServerFn({ method: "POST" })
  .validator(revokeAccountSessionSchema)
  .handler(async ({ data }): Promise<AccountActionOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return refused();
    return runRevokeAccountSession(buildDeps(), caller, readAccountToken(), data);
  });

export const revokeOtherSessions = createServerFn({ method: "POST" })
  .validator(emptyInput)
  .handler(async (): Promise<AccountActionOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return refused();
    const deps = buildDeps();
    return finishRotation(deps, await runRevokeOtherSessions(deps, caller, readAccountToken()));
  });

export const listSecurityEvents = createServerFn({ method: "POST" })
  .validator(emptyInput)
  .handler(async (): Promise<AccountSecurityEventItem[]> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return [];
    return runListSecurityEvents(buildDeps(), caller, readAccountToken());
  });

export const requestEmailChange = createServerFn({ method: "POST" })
  .validator(requestEmailChangeSchema)
  .handler(async ({ data }): Promise<EmailChangeRequestOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) {
      return { ok: false, reason: AccountActionReason.Generic, message: ACCOUNT_GENERIC_MESSAGE };
    }
    return runRequestEmailChange(buildDeps(), caller, readAccountToken(), data);
  });

export const confirmEmailChange = createServerFn({ method: "POST" })
  .validator(confirmEmailChangeSchema)
  .handler(async ({ data }): Promise<AccountActionOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return refused();
    const deps = buildDeps();
    return finishRotation(
      deps,
      await runConfirmEmailChange(deps, caller, readAccountToken(), data),
    );
  });
