import { Filter, X } from "lucide-react";

import { Button } from "@/components/shared/ui/button";

/** The situation a list was narrowed to from the dashboard, with a way to go back to the whole list. */
export function FocusChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-azul/30 bg-azul/10 px-3 py-2 text-sm text-foreground"
    >
      <Filter className="size-4 text-azul" aria-hidden="true" />
      <span>
        Mostrando só: <strong className="font-medium">{label}</strong>
      </span>
      <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={onClear}>
        <X aria-hidden="true" />
        Ver tudo
      </Button>
    </div>
  );
}
