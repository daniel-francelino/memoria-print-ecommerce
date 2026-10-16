import { z } from "zod";
import { NotificationFilter } from "@/lib/shared/notifications/types";

export const listNotificationsSchema = z.object({
  filter: z.nativeEnum(NotificationFilter),
  kind: z.string().max(60).optional(),
  limit: z.number().int().min(1).max(100),
});

export const markReadSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) });

export const snoozeSchema = z.object({
  id: z.string().uuid(),
  until: z.enum(["tomorrow", "week"]),
});

const leadDays = z.array(z.number().int().min(0).max(60)).min(1).max(5);

export const savePreferencesSchema = z.object({
  preferences: z
    .array(
      z.object({
        kind: z.string().max(60),
        enabled: z.boolean(),
        leadDays: leadDays.nullable(),
      }),
    )
    .max(50),
});
