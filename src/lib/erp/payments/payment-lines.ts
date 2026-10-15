import { parseEurosToCents } from "@/lib/shared/format";
import { PaymentMethod } from "@/lib/erp/payments/types";

export type DraftLine = {
  key: string;
  method: PaymentMethod;
  amount: string;
  tendered: string;
  verified: boolean;
  reference: string;
};

export const centsText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export const newLine = (amount = ""): DraftLine => ({
  key: crypto.randomUUID(),
  method: PaymentMethod.Cash,
  amount,
  tendered: "",
  verified: false,
  reference: "",
});

export const linesTotal = (lines: DraftLine[]) =>
  lines.reduce((sum, line) => {
    const cents = parseEurosToCents(line.amount);
    return sum + (typeof cents === "number" ? cents : 0);
  }, 0);

export const toPayloadLines = (lines: DraftLine[]) =>
  lines.map((line) => {
    const amount = parseEurosToCents(line.amount);
    const tendered = parseEurosToCents(line.tendered);
    return {
      method: line.method,
      amountCents: amount ?? Number.NaN,
      verified: line.verified,
      ...(line.method === PaymentMethod.Cash && typeof tendered === "number"
        ? { tenderedCents: tendered }
        : {}),
      ...(line.reference ? { reference: line.reference } : {}),
    };
  });

export const needsVerification = (lines: DraftLine[]) =>
  lines.some((line) => line.method !== PaymentMethod.Cash && !line.verified);
