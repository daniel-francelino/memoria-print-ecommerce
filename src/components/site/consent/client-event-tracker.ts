import { ClientEvent, type ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import { isConsentGranted } from "@/lib/shared/consent/consent-store";
import type { Language } from "@/lib/shared/language";
import {
  createDeduper,
  type ClientEventDeduper,
} from "@/components/site/consent/client-event-dedupe";
import { recordClientEvent } from "@/lib/site/shop/client-event.functions";
import type { ClientEventInput } from "@/lib/site/shop/client-event-schema";

export type ClientEventDetails = {
  language: Language;
  id?: string;
  origin?: ClientEventOrigin;
};

export type TrackerDeps = {
  granted: () => boolean;
  send: (input: ClientEventInput) => Promise<unknown>;
  deduper: ClientEventDeduper;
};

const UNDEDUPED: readonly ClientEvent[] = [ClientEvent.AddToBagClick];

export const toClientEventInput = (
  event: ClientEvent,
  details: ClientEventDetails,
): ClientEventInput => ({
  event,
  language: details.language,
  ...(details.id === undefined ? {} : { id: details.id }),
  ...(details.origin === undefined ? {} : { origin: details.origin }),
});

export const createTracker =
  (deps: TrackerDeps) =>
  (event: ClientEvent, details: ClientEventDetails): void => {
    if (!deps.granted()) return;
    const key = `${event}:${details.origin ?? ""}:${details.id ?? ""}`;
    if (!UNDEDUPED.includes(event) && !deps.deduper.fresh(key)) return;
    const sent = (() => {
      try {
        return Promise.resolve(deps.send(toClientEventInput(event, details)));
      } catch {
        return Promise.resolve();
      }
    })();
    sent.catch(() => undefined);
  };

export const track = createTracker({
  granted: isConsentGranted,
  send: (input) => recordClientEvent({ data: input }),
  deduper: createDeduper(),
});
