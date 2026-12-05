import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  draftSchema,
  emptyDraft,
  heldSchema,
  type Draft,
  type SaleDone,
} from "@/components/pdv/sell/pos-sell-draft";
import { findPosSaleByKey } from "@/lib/pdv/sell/pos.functions";
import { readStored, writeStored } from "@/lib/shared/stored";
import { posDraftKey, posHeldKey } from "@/lib/shared/stored-keys";

export function usePosDraft(sessionId: string) {
  const draftKey = posDraftKey(sessionId);
  const heldKey = posHeldKey(sessionId);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [held, setHeld] = useState<Draft[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [done, setDone] = useState<SaleDone | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const patch = (next: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...next, savedAt: Date.now() }));

  useEffect(() => {
    const saved = readStored(draftKey, draftSchema, emptyDraft());
    setHeld(readStored(heldKey, heldSchema, []));
    setDraft(saved);
    setHydrated(true);

    if (!saved.pending) return;
    void findPosSaleByKey({ data: { key: saved.attempt } })
      .then((result) => {
        if (result.ok && result.sale) {
          setDone({ id: result.sale.id, total: result.sale.totalCents, change: 0 });
          setDraft(emptyDraft());
          toast.success(`Venda ${result.sale.number} já estava concluída.`);
        } else if (result.ok) {
          setDraft((current) => ({ ...current, pending: false }));
          toast.info("A venda anterior não chegou a ser concluída. O carrinho foi mantido.");
        }
      })
      .catch(() => {
        toast.warning("Não foi possível verificar a venda anterior. Verifique sua conexão.");
      });
  }, [draftKey, heldKey]);

  useEffect(() => {
    if (hydrated) writeStored(draftKey, draft.cart.length > 0 ? draft : null);
  }, [hydrated, draft, draftKey]);
  useEffect(() => {
    if (hydrated) writeStored(heldKey, held.length > 0 ? held : null);
  }, [hydrated, held, heldKey]);

  function putOnHold() {
    if (draft.cart.length === 0) return;
    setHeld((current) => [...current, draft]);
    setDraft(emptyDraft());
    toast.info("Venda posta em espera. Não reserva estoque.");
  }

  function resume(index: number) {
    const chosen = held[index];
    if (!chosen) return;
    const rest = held.filter((_, position) => position !== index);
    setHeld(draft.cart.length > 0 ? [...rest, draft] : rest);
    setDraft(chosen);
  }

  function markPending(pending: boolean) {
    if (pending) writeStored(draftKey, { ...draft, pending: true, savedAt: Date.now() });
    setDraft((current) => ({ ...current, pending }));
  }

  return {
    draft,
    draftRef,
    setDraft,
    held,
    done,
    setDone,
    patch,
    reset: () => setDraft(emptyDraft()),
    putOnHold,
    resume,
    discardHeld: (index: number) => setHeld((current) => current.filter((_, i) => i !== index)),
    markPending,
  };
}
