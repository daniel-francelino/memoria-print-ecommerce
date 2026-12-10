import { useCallback, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { ConsentBanner } from "@/components/site/consent/consent-banner";
import { ConsentContext, type ConsentControls } from "@/components/site/consent/consent-context";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ConsentStatus } from "@/lib/shared/consent/consent-constants";
import {
  ConsentActionType,
  ConsentOrigin,
  consentUiReducer,
  initialConsentUiState,
  isBannerVisible,
  shouldFocusHeading,
} from "@/lib/shared/consent/consent-state";
import { refreshConsent, setConsent } from "@/lib/shared/consent/consent-store";

export function ConsentProvider({
  enabled,
  docked = true,
  children,
}: {
  enabled: boolean;
  docked?: boolean;
  children: ReactNode;
}) {
  const texts = useShopTexts().consent;
  const [state, dispatch] = useReducer(consentUiReducer, initialConsentUiState);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const wasFooterOpen = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    dispatch({ type: ConsentActionType.Hydrate, stored: refreshConsent() });
  }, [enabled]);

  const visible = isBannerVisible(state, enabled);
  const footerOpen = visible && state.origin === ConsentOrigin.Footer;

  useEffect(() => {
    if (wasFooterOpen.current && !footerOpen) triggerRef.current?.focus();
    wasFooterOpen.current = footerOpen;
  }, [footerOpen]);

  const reopen = useCallback(() => dispatch({ type: ConsentActionType.Reopen }), []);
  const onChoose = useCallback((status: ConsentStatus) => {
    setConsent(status);
    dispatch({ type: ConsentActionType.Choose, status });
  }, []);
  const onDismiss = useCallback(() => dispatch({ type: ConsentActionType.Dismiss }), []);

  const controls = useMemo<ConsentControls>(
    () => ({ enabled, reopen, triggerRef }),
    [enabled, reopen],
  );

  const announcement =
    state.announced === ConsentStatus.Granted
      ? texts.savedGranted
      : state.announced === ConsentStatus.Denied
        ? texts.savedDenied
        : "";

  return (
    <ConsentContext.Provider value={controls}>
      {enabled ? (
        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>
      ) : null}
      {visible ? (
        <ConsentBanner
          docked={docked}
          focusHeading={shouldFocusHeading(state)}
          onChoose={onChoose}
          onDismiss={onDismiss}
        />
      ) : null}
      {children}
    </ConsentContext.Provider>
  );
}
