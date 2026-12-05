import type { Failure } from "@/lib/shared/server-utils";

export const listFailure = (data: { ok: true } | Failure | undefined, isLoading: boolean) => {
  if (isLoading) return null;
  if (!data) return "Verifique sua conexão e tente de novo.";
  return data.ok ? null : data.message;
};
