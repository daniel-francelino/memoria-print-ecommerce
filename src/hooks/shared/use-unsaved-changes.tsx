import { useBlocker } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";

type GuardContextValue = {
  /** Whether any form on screen holds changes that were not saved. */
  hasUnsaved: boolean;
  setDirty: (id: symbol, dirty: boolean) => void;
  confirmDiscard: () => Promise<boolean>;
};

const GuardContext = createContext<GuardContextValue | null>(null);
let bypassNext = false;

/** Call before navigating after a successful save, so the guard stays quiet once. */
export const bypassUnsavedGuard = () => {
  bypassNext = true;
};

/** Place once inside the router to provide the shared, branded confirmation modal. */
export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const [dirtyIds, setDirtyIds] = useState<Set<symbol>>(() => new Set());
  const [manualConfirm, setManualConfirm] = useState<((confirmed: boolean) => void) | null>(null);
  const handledPrompt = useRef(false);
  const blocked = useBlocker({
    shouldBlockFn: () => {
      if (bypassNext) {
        bypassNext = false;
        return false;
      }
      return dirtyIds.size > 0;
    },
    withResolver: true,
    // Closing or reloading the tab also loses the work: let the browser ask.
    enableBeforeUnload: () => dirtyIds.size > 0,
  });

  const setDirty = useCallback((id: symbol, dirty: boolean) => {
    setDirtyIds((current) => {
      if (current.has(id) === dirty) return current;
      const next = new Set(current);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const confirmDiscard = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        setManualConfirm(() => resolve);
      }),
    [],
  );

  const hasUnsaved = dirtyIds.size > 0;
  const contextValue = useMemo(
    () => ({ hasUnsaved, setDirty, confirmDiscard }),
    [hasUnsaved, setDirty, confirmDiscard],
  );
  const routerBlocked = blocked.status === "blocked";

  function closePrompt(confirmed: boolean) {
    if (confirmed) handledPrompt.current = true;
    if (routerBlocked) {
      if (confirmed) blocked.proceed();
      else blocked.reset();
    }
    if (manualConfirm) {
      manualConfirm(confirmed);
      setManualConfirm(null);
    }
  }

  return (
    <GuardContext.Provider value={contextValue}>
      {children}
      <ConfirmDialog
        open={routerBlocked || manualConfirm !== null}
        onOpenChange={(open) => {
          if (open) return;
          if (handledPrompt.current) {
            handledPrompt.current = false;
            return;
          }
          closePrompt(false);
        }}
        title="Sair sem salvar?"
        description="Tem alterações por salvar. Se sair agora, essas alterações serão perdidas."
        confirmLabel="Sair sem salvar"
        onConfirm={() => {
          closePrompt(true);
          return true;
        }}
      />
    </GuardContext.Provider>
  );
}

/** Guards in-app navigation and exposes the same modal for in-page record changes. */
export function useUnsavedChanges(dirty: boolean) {
  const context = useContext(GuardContext);
  if (!context)
    throw new Error("useUnsavedChanges precisa estar dentro de UnsavedChangesProvider.");

  const id = useMemo(() => Symbol("unsaved-changes"), []);
  useEffect(() => {
    context.setDirty(id, dirty);
    return () => context.setDirty(id, false);
  }, [context, dirty, id]);

  return dirty ? context.confirmDiscard : async () => true;
}

/** Whether any form on screen has unsaved changes (e.g. to warn before publishing). */
export function useHasUnsavedChanges(): boolean {
  return useContext(GuardContext)?.hasUnsaved ?? false;
}
