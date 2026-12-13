import { z } from "zod";
import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";

const ID_EVENTS: readonly ClientEvent[] = [
  ClientEvent.ProductView,
  ClientEvent.CollectionView,
  ClientEvent.AddToBagClick,
];

const eventValues = Object.values(ClientEvent) as [ClientEvent, ...ClientEvent[]];
const originValues = Object.values(ClientEventOrigin) as [
  ClientEventOrigin,
  ...ClientEventOrigin[],
];

export const clientEventSchema = z
  .object({
    event: z.enum(eventValues),
    origin: z.enum(originValues).optional(),
    id: z.string().uuid().optional(),
    language: z.enum(SUPPORTED_LANGUAGES),
  })
  .strict()
  .superRefine((value, ctx) => {
    const needsId = ID_EVENTS.includes(value.event);
    const needsOrigin = value.event === ClientEvent.AddToBagClick;
    if (needsId !== (value.id !== undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["id"], message: "id" });
    }
    if (needsOrigin !== (value.origin !== undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["origin"], message: "origin" });
    }
  });

export type ClientEventInput = z.infer<typeof clientEventSchema>;
