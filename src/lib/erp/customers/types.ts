import type { ValueOf } from "@/lib/shared/enums";

export const CustomerStatus = {
  Active: "active",
  Archived: "archived",
} as const;
export type CustomerStatus = ValueOf<typeof CustomerStatus>;

export const customerStatusLabels: Record<CustomerStatus, string> = {
  [CustomerStatus.Active]: "Ativo",
  [CustomerStatus.Archived]: "Arquivado",
};

export type Address = {
  recipient: string;
  line1: string;
  line2: string;
  postalCode: string;
  city: string;
  country: string;
};

export type Customer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** ISO code of the phone's country (`PT`, `BR`); `null` for numbers saved without one. */
  phoneCountry: string | null;
  /** Instagram handle without the `@`. */
  instagram: string | null;
  /** Birthday as `aaaa-mm-dd`. */
  birthDate: string | null;
  address: Address;
  sourceId: string | null;
  sourceName: string | null;
  sourceRef: string | null;
  notes: string | null;
  status: CustomerStatus;
  createdAt: string;
};

export type CustomerListItem = Pick<
  Customer,
  "id" | "name" | "email" | "phone" | "instagram" | "status" | "sourceName" | "createdAt"
>;

export type CustomerMatch = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: CustomerStatus;
  matchedBy: "email" | "phone";
};

export type CustomerSource = { id: string; name: string };

export type CustomerOrderSummary = {
  id: string;
  number: string;
  status: string;
  dueDate: string | null;
  totalCents: number;
};

export const hasFullAddress = (address: Address) =>
  !!(address.line1 && address.postalCode && address.city && address.country);
