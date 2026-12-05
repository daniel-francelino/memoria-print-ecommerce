import { z } from "zod";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  withFloor,
  withinLimits,
  type AccountCaller,
  type AccountDeps,
} from "@/lib/site/shop/account/account";
import {
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
  AccountActionReason,
  AccountStatus,
  accountRotateAnswerSchema,
  type AccountActionOutcome,
  type AccountRotatingResult,
} from "@/lib/site/shop/account/account-types";

export const SessionFailure = {
  ListFailed: "account_sessions_list_failed",
  RevokeFailed: "account_session_revoke_failed",
  RevokeOthersFailed: "account_sessions_revoke_others_failed",
  EventsFailed: "account_security_events_failed",
} as const;

export const SECURITY_EVENTS_LIMIT = 20;

const SCOPE_SESSIONS = "acct-ses";
const SESSIONS_PER_IP = 240;
const SESSIONS_PER_SESSION = 120;
const SCOPE_REVOKE_ONE = "acct-srv";
const REVOKE_ONE_PER_IP = 20;
const REVOKE_ONE_PER_SESSION = 20;
const SCOPE_REVOKE_OTHERS = "acct-rvo";
const REVOKE_OTHERS_PER_IP = 5;
const REVOKE_OTHERS_PER_SESSION = 5;

export const revokeAccountSessionSchema = z.object({ id: z.string().uuid() });
export type RevokeAccountSession = z.infer<typeof revokeAccountSessionSchema>;

export const revokeOtherSessionsSchema = z.object({});

const isoDate = z.string().datetime({ offset: true });

export const accountSessionsListSchema = z.array(
  z.object({
    id: z.string().uuid(),
    label: z.string().nullable(),
    country: z.string().nullable(),
    createdAt: isoDate,
    lastSeenAt: isoDate,
    current: z.boolean(),
  }),
);
export type AccountSessionItem = z.infer<typeof accountSessionsListSchema>[number];

export const AccountSecurityEventKind = {
  PasswordChanged: "password_changed",
  PasswordReset: "password_reset",
  CredentialAdded: "credential_added",
  CredentialRemoved: "credential_removed",
  EmailChanged: "email_changed",
  SessionsRevoked: "sessions_revoked",
  Locked: "locked",
  GoogleLinked: "google_linked",
  DataExported: "data_exported",
} as const;
export type AccountSecurityEventKind =
  (typeof AccountSecurityEventKind)[keyof typeof AccountSecurityEventKind];

const securityEventSchema = z.object({
  kind: z.nativeEnum(AccountSecurityEventKind),
  createdAt: isoDate,
});
export type AccountSecurityEventItem = z.infer<typeof securityEventSchema>;

export const accountSecurityEventsSchema = z.array(z.unknown()).transform((items) =>
  items.flatMap((item) => {
    const parsed = securityEventSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }),
);

const generic = (): { ok: false; reason: AccountActionReason; message: string } => ({
  ok: false,
  reason: AccountActionReason.Generic,
  message: ACCOUNT_GENERIC_MESSAGE,
});

const sessionAllowed = async (
  deps: AccountDeps,
  scope: string,
  caller: AccountCaller,
  token: string,
  perIp: number,
  perSession: number,
) => withinLimits(deps, scope, caller, await deps.tokenHash(token), perIp, perSession);

export const runListAccountSessions = async (
  deps: AccountDeps,
  caller: AccountCaller,
  token: string | null,
): Promise<AccountSessionItem[]> => {
  if (!token) return [];
  if (
    !(await sessionAllowed(
      deps,
      SCOPE_SESSIONS,
      caller,
      token,
      SESSIONS_PER_IP,
      SESSIONS_PER_SESSION,
    ))
  ) {
    return [];
  }
  try {
    const parsed = accountSessionsListSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerSessionsList, {
        p_token_hash: await deps.tokenHash(token),
      }),
    );
    return parsed.success ? parsed.data : [];
  } catch {
    deps.fail(SessionFailure.ListFailed);
    return [];
  }
};

export const runListSecurityEvents = async (
  deps: AccountDeps,
  caller: AccountCaller,
  token: string | null,
): Promise<AccountSecurityEventItem[]> => {
  if (!token) return [];
  if (
    !(await sessionAllowed(
      deps,
      SCOPE_SESSIONS,
      caller,
      token,
      SESSIONS_PER_IP,
      SESSIONS_PER_SESSION,
    ))
  ) {
    return [];
  }
  try {
    const parsed = accountSecurityEventsSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerSecurityEventsList, {
        p_token_hash: await deps.tokenHash(token),
        p_limit: SECURITY_EVENTS_LIMIT,
      }),
    );
    return parsed.success ? parsed.data : [];
  } catch {
    deps.fail(SessionFailure.EventsFailed);
    return [];
  }
};

export const runRevokeAccountSession = (
  deps: AccountDeps,
  caller: AccountCaller,
  token: string | null,
  input: RevokeAccountSession,
): Promise<AccountActionOutcome> =>
  withFloor(deps, async () => {
    if (!token) return generic();
    if (
      !(await sessionAllowed(
        deps,
        SCOPE_REVOKE_ONE,
        caller,
        token,
        REVOKE_ONE_PER_IP,
        REVOKE_ONE_PER_SESSION,
      ))
    ) {
      return generic();
    }
    try {
      const done = await deps.rpc(ServiceRpc.CustomerSessionRevokeById, {
        p_token_hash: await deps.tokenHash(token),
        p_public_id: input.id,
      });
      return done === true ? { ok: true as const } : generic();
    } catch {
      deps.fail(SessionFailure.RevokeFailed);
      return generic();
    }
  });

export const runRevokeOtherSessions = (
  deps: AccountDeps,
  caller: AccountCaller,
  token: string | null,
): Promise<AccountRotatingResult> =>
  withFloor(deps, async () => {
    if (!token) return generic();
    if (
      !(await sessionAllowed(
        deps,
        SCOPE_REVOKE_OTHERS,
        caller,
        token,
        REVOKE_OTHERS_PER_IP,
        REVOKE_OTHERS_PER_SESSION,
      ))
    ) {
      return generic();
    }
    const next = deps.newToken();
    try {
      const parsed = accountRotateAnswerSchema.safeParse(
        await deps.rpc(ServiceRpc.CustomerSessionsRevokeOthers, {
          p_token_hash: await deps.tokenHash(token),
          p_new_token_hash: await deps.tokenHash(next),
        }),
      );
      if (!parsed.success) return generic();
      if (parsed.data.status === AccountStatus.Ok) {
        return { ok: true as const, token: next, expiresAt: parsed.data.sessionExpiresAt };
      }
      if (parsed.data.status === AccountStatus.StepUpRequired) {
        return {
          ok: false as const,
          reason: AccountActionReason.StepUpRequired,
          message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
        };
      }
      return generic();
    } catch {
      deps.fail(SessionFailure.RevokeOthersFailed);
      return generic();
    }
  });
