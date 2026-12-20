import { GEO_SMALL_CELL_TEXT, SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import { geoCellOf } from "./format";

export function CountCell({ value, strong = false }: { value: number; strong?: boolean }) {
  const text = geoCellOf(value);
  if (text === GEO_SMALL_CELL_TEXT) {
    return (
      <span className="inline-block min-w-[34px] rounded-full bg-areia-escura px-2 py-0.5 text-center text-xs text-muted-foreground">
        {text}
      </span>
    );
  }
  return <span className={strong ? "font-semibold" : undefined}>{text}</span>;
}

export function CellText({ text }: { text: string }) {
  if (text !== SMALL_CELL_TEXT) return <>{text}</>;
  return (
    <span className="inline-block min-w-[34px] rounded-full bg-areia-escura px-2 py-0.5 text-center text-xs text-muted-foreground">
      {text}
    </span>
  );
}
