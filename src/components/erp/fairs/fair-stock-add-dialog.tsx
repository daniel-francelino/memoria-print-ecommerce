import { useQuery } from "@tanstack/react-query";
import { PackagePlus, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

import { NumberField } from "@/components/shared/admin/form-fields";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { saveFairPackingItem, searchStockForFair } from "@/lib/erp/fairs/fairs.functions";

import { parseQty, type RunAction } from "./fair-stock-shared";

/** Adds an item of the stock to the planned list of a fair. */
export function FairStockAddDialog({
  fairId,
  open,
  onOpenChange,
  busy,
  run,
}: {
  fairId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  run: RunAction;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [planned, setPlanned] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPicked(null);
      setPlanned("");
      setSearch("");
      setError(null);
    }
  }, [open]);

  const found = useQuery({
    queryKey: ["fair-stock-search", debounced],
    queryFn: () => searchStockForFair({ data: { search: debounced || undefined } }),
    enabled: open && search.length > 0,
  });

  async function addItem() {
    setError(null);
    const value = parseQty(planned);
    if (!picked || !(value > 0)) {
      setError("Escolha o artigo e indique a quantidade prevista.");
      return;
    }
    const ok = await run(
      () => saveFairPackingItem({ data: { fairId, stockItemId: picked.id, planned: value } }),
      "Lista atualizada.",
    );
    if (ok) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
            Acrescentar à lista prevista
          </DialogTitle>
          <DialogDescription>
            Escolha o artigo, a embalagem ou o material e a quantidade que pretende levar.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {picked ? (
            <p className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground">
              {picked.name}
              <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(null)}>
                <X aria-hidden="true" />
                Trocar
              </Button>
            </p>
          ) : (
            <div className="space-y-2">
              <Input
                type="search"
                aria-label="Pesquisar artigo de estoque"
                placeholder="Pesquisar artigo, embalagem ou material"
                value={search}
                autoFocus
                onChange={(event) => setSearch(event.target.value)}
              />
              {found.isFetching && search.length > 0 ? (
                <ListSkeleton rows={2} height="h-9" />
              ) : found.data?.ok && found.data.items.length > 0 ? (
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {found.data.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="w-full rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                        onClick={() => setPicked({ id: item.id, name: item.name })}
                      >
                        {item.name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : search.length > 0 && found.data?.ok ? (
                <p className="text-sm text-muted-foreground">Nenhum artigo encontrado.</p>
              ) : null}
            </div>
          )}
          <NumberField
            id="pack-planned"
            label="Quantidade prevista"
            className="w-32"
            value={planned}
            onValueChange={setPlanned}
            disabled={busy}
          />
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void addItem()}>
            <Plus aria-hidden="true" />
            Acrescentar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
