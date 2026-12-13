import { z } from "zod";
import {
  ECB_CURRENCY_PATTERN,
  ECB_DATE_PATTERN,
  ECB_DECIMAL_PATTERN,
} from "@/lib/shared/fx/ecb/endpoints";

export const ecbDailySchema = z.object({
  date: z
    .string()
    .regex(ECB_DATE_PATTERN)
    .refine((value) => !Number.isNaN(Date.parse(value))),
  rates: z
    .array(
      z.object({
        currency: z.string().regex(ECB_CURRENCY_PATTERN),
        rate: z.string().regex(ECB_DECIMAL_PATTERN),
      }),
    )
    .min(1),
});

export type EcbDaily = z.infer<typeof ecbDailySchema>;
