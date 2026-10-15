import { type ReactNode } from "react";
import { SortableList, SortableRow, useSortableOrder } from "@/components/cms/editor/sortable-list";
import { type SiteMenuItem } from "@/lib/shared/content/types";
import { type Item } from "@/components/cms/menus/menu-form-shared";

/** The sub-links of a link: dragged and moved among themselves. */
export function ChildList({
  kids,
  disabled,
  onChange,
  renderCard,
}: {
  kids: Item[];
  disabled: boolean;
  onChange: (next: Item[]) => void;
  renderCard: (
    child: Item,
    handle: ReactNode,
    nav: { first: boolean; last: boolean; onStep: (direction: -1 | 1) => void },
  ) => ReactNode;
}) {
  const order = useSortableOrder({ list: kids, idOf: (kid) => kid.id, onChange });
  return (
    <SortableList order={order} as="ul" className="ml-6 mt-2 space-y-2 border-l border-border pl-3">
      {kids.map((kid, index) => (
        <SortableRow
          key={kid.id}
          as="li"
          id={kid.id}
          label={kid.label.pt || "link"}
          disabled={disabled}
          sortable={kids.length > 1}
        >
          {(handle) =>
            renderCard(kid, handle, {
              first: index === 0,
              last: index === kids.length - 1,
              onStep: (direction) => order.step(index, direction),
            })
          }
        </SortableRow>
      ))}
    </SortableList>
  );
}

export type { SiteMenuItem };
