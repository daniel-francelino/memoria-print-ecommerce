import { centsToEurosInput } from "@/lib/shared/format";

export type InstallmentDraft = {
  key: string;
  id: string | null;
  amount: string;
  dueOn: string;
  paidOn: string | null;
};

export const MAX_INSTALLMENTS = 12;

const pad = (value: number) => String(value).padStart(2, "0");

export function addMonths(isoDate: string, months: number) {
  const [year = 0, month = 1, day = 1] = isoDate.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(day, lastDay))}`;
}

export function splitInstallments(
  totalCents: number,
  count: number,
  firstDue: string,
): InstallmentDraft[] {
  const base = Math.floor(totalCents / count);
  return Array.from({ length: count }, (_, index) => ({
    key: crypto.randomUUID(),
    id: null,
    amount: centsToEurosInput(index === count - 1 ? totalCents - base * (count - 1) : base),
    dueOn: addMonths(firstDue, index),
    paidOn: null,
  }));
}
