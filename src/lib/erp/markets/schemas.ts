import { z } from "zod";
import {
  marketCriterionInput,
  marketPatch,
  marketShippingSwitchInput,
  marketStateInput,
} from "@/lib/shared/markets/schemas";

export const marketIdSchema = z.object({ id: z.string().uuid() });

export const saveMarketSchema = z.object({
  id: z.string().uuid(),
  patch: marketPatch,
  version: z.number().int().min(1),
});

export const setMarketCriterionSchema = marketCriterionInput;
export const setMarketStateSchema = marketStateInput;
export const setMarketShippingSwitchSchema = marketShippingSwitchInput;
