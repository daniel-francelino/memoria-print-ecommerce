import { useBlocker } from "@tanstack/react-router";
import { useCallback } from "react";

export const UNSAVED_MESSAGE = "Tem alterações por guardar. Sair sem guardar?";

/**
 * Warns before losing unsaved changes: on navigation inside the app, and on closing or
 * reloading the tab. Returns a function for in-page changes (e.g. switching the record being
 * edited) that asks for confirmation when there is something to lose.
 */
export const useUnsavedChanges = (dirty: boolean) => {
  useBlocker({
    shouldBlockFn: () => dirty && !window.confirm(UNSAVED_MESSAGE),
    enableBeforeUnload: dirty,
  });

  return useCallback(() => !dirty || window.confirm(UNSAVED_MESSAGE), [dirty]);
};
