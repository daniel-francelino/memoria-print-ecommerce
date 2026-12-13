import { useCallback, useEffect } from "react";
import { useConsentControls } from "@/components/site/consent/consent-context";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import type { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import { isConsentGranted } from "@/lib/shared/consent/consent-store";
import type { Language } from "@/lib/shared/language";

export type ClientEventTarget = { id?: string; origin?: ClientEventOrigin };

export const trackClientEvent = (
  event: ClientEvent,
  language: Language,
  target: ClientEventTarget,
  enabled: boolean,
): void => {
  if (!enabled || !isConsentGranted()) return;
  void import("@/components/site/consent/client-event-tracker")
    .then((module) => module.track(event, { language, ...target }))
    .catch(() => undefined);
};

export const useClientEvent = () => {
  const language = useShopLanguage();
  const enabled = useConsentControls()?.enabled === true;
  return useCallback(
    (event: ClientEvent, target: ClientEventTarget = {}) =>
      trackClientEvent(event, language, target, enabled),
    [language, enabled],
  );
};

export const useViewEvent = (event: ClientEvent, id?: string, active = true): void => {
  const track = useClientEvent();
  useEffect(() => {
    if (active) track(event, id === undefined ? undefined : { id });
  }, [active, event, id, track]);
};
