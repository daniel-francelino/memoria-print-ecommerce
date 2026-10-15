import type { ValueOf } from "@/lib/shared/enums";

export const AccountStatus = {
  Pending: "pending",
  Approved: "approved",
  Rejected: "rejected",
  Suspended: "suspended",
} as const;
export type AccountStatus = ValueOf<typeof AccountStatus>;

export const statusLabels: Record<AccountStatus, string> = {
  [AccountStatus.Pending]: "Pendente",
  [AccountStatus.Approved]: "Aprovada",
  [AccountStatus.Rejected]: "Recusada",
  [AccountStatus.Suspended]: "Suspensa",
};

/** Role as shown next to a user. `isSystem` marks the protected `admin` role. */
export type UserRole = {
  id: string;
  key: string;
  name: string;
  isSystem: boolean;
};

export type RoleSummary = UserRole & {
  description: string | null;
};

export type AuthProfile = {
  id: string;
  name: string;
  username: string;
  email: string;
  status: AccountStatus;
  role: UserRole | null;
};

export type AuthState = {
  user: { id: string; email: string } | null;
  profile: AuthProfile | null;
  /** Effective actions of the caller (every action for the `admin` role). */
  actions: string[];
};

export type ProfileRow = AuthProfile & {
  created_at: string;
  decision_note: string | null;
};

export type ActionInfo = {
  key: string;
  module: string;
  description: string;
  adminOnly: boolean;
  requires: string[];
};

export type RoleDetail = RoleSummary & {
  /** Empty for system roles, which hold every action implicitly. */
  actions: string[];
  userCount: number;
};
