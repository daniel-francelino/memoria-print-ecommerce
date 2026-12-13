import type { ConsentStatus } from "@/lib/shared/consent/consent-constants";

export const ConsentOrigin = { Automatic: "automatic", Footer: "footer" } as const;
export type ConsentOrigin = (typeof ConsentOrigin)[keyof typeof ConsentOrigin];

export const ConsentActionType = {
  Hydrate: "hydrate",
  Reopen: "reopen",
  Choose: "choose",
  Dismiss: "dismiss",
} as const;

export type ConsentUiState = {
  ready: boolean;
  status: ConsentStatus | null;
  open: boolean;
  origin: ConsentOrigin;
  announced: ConsentStatus | null;
};

export type ConsentAction =
  | { type: typeof ConsentActionType.Hydrate; stored: ConsentStatus | null }
  | { type: typeof ConsentActionType.Reopen }
  | { type: typeof ConsentActionType.Choose; status: ConsentStatus }
  | { type: typeof ConsentActionType.Dismiss };

export const initialConsentUiState: ConsentUiState = {
  ready: false,
  status: null,
  open: false,
  origin: ConsentOrigin.Automatic,
  announced: null,
};

export const consentUiReducer = (state: ConsentUiState, action: ConsentAction): ConsentUiState => {
  switch (action.type) {
    case ConsentActionType.Hydrate:
      return {
        ready: true,
        status: action.stored,
        open: action.stored === null,
        origin: ConsentOrigin.Automatic,
        announced: null,
      };
    case ConsentActionType.Reopen:
      if (!state.ready) return state;
      return { ...state, open: true, origin: ConsentOrigin.Footer, announced: null };
    case ConsentActionType.Choose:
      if (!state.ready) return state;
      return {
        ...state,
        status: action.status,
        open: false,
        origin: ConsentOrigin.Automatic,
        announced: action.status,
      };
    case ConsentActionType.Dismiss:
      if (!state.ready || !state.open) return state;
      return { ...state, open: false, origin: ConsentOrigin.Automatic };
  }
};

export const isBannerVisible = (state: ConsentUiState, enabled: boolean): boolean =>
  enabled && state.ready && state.open;

export const shouldFocusHeading = (state: ConsentUiState): boolean =>
  state.open && state.origin === ConsentOrigin.Footer;
