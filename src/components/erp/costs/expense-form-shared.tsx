import { type CostComponent, type ExpenseNature } from "@/lib/erp/costs/types";

export const NONE = "none";

export type AllocationDraft = {
  key: string;
  amount: string;
  nature: ExpenseNature;
  component: CostComponent | typeof NONE;
  order: { id: string; number: string } | null;
  fair: string;
  label: string;
};
