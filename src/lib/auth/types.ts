export type AppRole = "admin" | "operator";
export type AccountStatus = "pending" | "approved" | "rejected" | "suspended";

export const roleLabels: Record<AppRole, string> = {
  admin: "Administração",
  operator: "Operação",
};

export const statusLabels: Record<AccountStatus, string> = {
  pending: "Pendente",
  approved: "Aprovada",
  rejected: "Recusada",
  suspended: "Suspensa",
};

export type AuthProfile = {
  id: string;
  name: string;
  email: string;
  status: AccountStatus;
  role: AppRole | null;
};

export type AuthState = {
  user: { id: string; email: string } | null;
  profile: AuthProfile | null;
};

export type ProfileRow = AuthProfile & {
  created_at: string;
  decision_note: string | null;
};
