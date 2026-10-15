import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";

/**
 * State of the create/edit side panel opened from a list: which record is being edited, the
 * form's dirty/busy state (reported by the form), the unsaved-changes confirmation on close
 * and returning focus to whatever opened the panel.
 *
 * `onCreated` runs after a record was created from the panel (for example to open its page).
 */
export function useEditorSheet<T>(
  listQueryKey: readonly unknown[],
  options: { onCreated?: (id: string) => void | Promise<void> } = {},
) {
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<{ item?: T } | null>(null);
  const [formState, setFormState] = useState({ dirty: false, busy: false });
  const confirmDiscard = useUnsavedChanges(formState.dirty);
  const trigger = useRef<HTMLElement | null>(null);

  function open(item?: T) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFormState({ dirty: false, busy: false });
    setEditor(item === undefined ? {} : { item });
  }

  async function close() {
    if (formState.busy) return;
    if (formState.dirty && !(await confirmDiscard())) return;
    setEditor(null);
  }

  /** Called by the form once it saved: closes the panel and refreshes the list. */
  async function saved(createdId?: string) {
    setEditor(null);
    // The panel is gone and what it held is saved: it is no longer "unsaved", so the guard must not block
    // the navigation to the new record (it kept the last dirty state of the closed form).
    setFormState({ dirty: false, busy: false });
    await queryClient.invalidateQueries({ queryKey: listQueryKey });
    if (createdId && options.onCreated) {
      bypassUnsavedGuard();
      await options.onCreated(createdId);
    }
  }

  return {
    editor,
    formState,
    setFormState,
    open,
    close,
    saved,
    restoreFocus: (event: Event) => {
      event.preventDefault();
      trigger.current?.focus();
    },
  };
}
