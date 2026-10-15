import { componentIcon } from "@/components/cms/editor/component-icons";
import { componentDef } from "@/lib/shared/content/blocks";
import type { PlacedBlock } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

/** A block as an icon in the thin strip: select it; hidden ones are dimmed, incomplete ones marked. */
export function CompactBlock({
  block,
  current,
  incomplete,
  onSelect,
}: {
  block: PlacedBlock;
  current: boolean;
  incomplete: boolean;
  onSelect: () => void;
}) {
  const Icon = componentIcon(block.component);
  const label = block.name || componentDef(block.component)?.label || block.component;
  return (
    <li>
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        aria-label={`${label}${block.visible ? "" : " (oculto)"}${incomplete ? " (incompleto)" : ""}`}
        title={label}
        onClick={onSelect}
        className={cn(
          "relative flex size-10 items-center justify-center rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          current ? "border-primary bg-accent" : "border-transparent hover:bg-accent",
          !block.visible && "opacity-50",
        )}
      >
        <Icon className="size-5 text-muted-foreground" aria-hidden />
        {incomplete ? (
          <span className="absolute right-1 top-1 size-2 rounded-full bg-destructive" aria-hidden />
        ) : null}
      </button>
    </li>
  );
}
