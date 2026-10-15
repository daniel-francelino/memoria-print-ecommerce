import { useLayoutEffect, useRef, useState } from "react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { PrintCard } from "@/components/site/print/print-card";
import { useResponsiveColumns } from "@/lib/shared/use-responsive-columns";
import type { CollectionPrint } from "@/lib/shared/content/collections-types";
import type { Language } from "@/lib/shared/language";

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

/**
 * Window-virtualized replacement for a plain `.map()` grid: only the rows
 * near the viewport are actually mounted, which keeps a large catalog light
 * to render. Rows are grouped to match the CSS grid's own column count
 * (useResponsiveColumns) and measured dynamically (measureElement) since
 * each print has its own aspect ratio and description length.
 *
 * Trade-off accepted deliberately: virtualized rows outside the viewport
 * don't exist in the initial server-rendered HTML, so a crawler that
 * doesn't run JS sees fewer prints per collection than before.
 */
export function VirtualizedPrintGrid({
  prints,
  language,
  ctaLabel,
  ctaHrefFor,
  enableLightbox = false,
  closeLabel,
}: {
  prints: CollectionPrint[];
  language: Language;
  ctaLabel: string;
  ctaHrefFor: (print: CollectionPrint) => string;
  enableLightbox?: boolean;
  closeLabel?: string;
}) {
  const columns = useResponsiveColumns();
  const parentRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const rows = chunk(prints, columns);

  useLayoutEffect(() => {
    function measure() {
      if (parentRef.current) setScrollMargin(parentRef.current.offsetTop);
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [columns]);

  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => 460,
    overscan: 2,
    scrollMargin,
  });

  return (
    <div ref={parentRef} style={{ position: "relative", height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const row = rows[virtualRow.index];
        if (!row) return null;
        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${virtualRow.start - scrollMargin}px)`,
            }}
          >
            <div className="grid grid-cols-2 gap-6 pb-6 sm:grid-cols-3 lg:grid-cols-4 lg:gap-8">
              {row.map((print, i) => (
                <PrintCard
                  key={print.id}
                  print={print}
                  language={language}
                  rotateClass={i % 2 === 0 ? "sm:-rotate-1" : "sm:rotate-1"}
                  delay={i * 0.05}
                  ctaLabel={ctaLabel}
                  ctaHref={ctaHrefFor(print)}
                  enableLightbox={enableLightbox}
                  closeLabel={closeLabel ?? ""}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
