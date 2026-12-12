import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/shared/utils";

export enum BagItemRowVariant {
  Compact = "compact",
  Responsive = "responsive",
}

const removeButtonClass =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-tinta-suave transition-colors hover:bg-areia-escura hover:text-terracota-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

export function BagItemRemoveButton({
  label,
  busy,
  onRemove,
}: {
  label: string;
  busy: boolean;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={busy}
      onClick={onRemove}
      className={removeButtonClass}
    >
      <span className="flex size-6 items-center justify-center rounded-full border border-borda">
        <X className="size-3.5" aria-hidden />
      </span>
    </button>
  );
}

export function BagItemRow({
  variant,
  image,
  info,
  quantity,
  price,
  remove,
}: {
  variant: BagItemRowVariant;
  image: ReactNode;
  info: ReactNode;
  quantity: ReactNode;
  price: ReactNode;
  remove: ReactNode;
}) {
  const wide = variant === BagItemRowVariant.Responsive;
  return (
    <div
      className={cn(
        "grid min-h-0 grid-cols-[4rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 overflow-hidden border-b border-borda py-4",
        wide &&
          "md:grid-cols-[6rem_minmax(0,1fr)_auto_minmax(5rem,auto)_auto] md:items-center md:gap-x-5 md:py-5",
      )}
    >
      <div className="col-start-1 row-start-1">{image}</div>
      <div className="col-start-2 row-start-1 flex min-w-0 flex-col gap-1">{info}</div>
      <div
        className={cn(
          "col-start-3 row-start-1 min-w-0 text-right tabular-nums",
          wide && "md:col-start-4",
        )}
      >
        {price}
      </div>
      <div
        className={cn(
          "col-span-2 col-start-1 row-start-2 flex items-center",
          wide && "md:col-span-1 md:col-start-3 md:row-start-1",
        )}
      >
        {quantity}
      </div>
      <div
        className={cn(
          "col-start-3 row-start-2 flex justify-end",
          wide && "md:col-start-5 md:row-start-1",
        )}
      >
        {remove}
      </div>
    </div>
  );
}
