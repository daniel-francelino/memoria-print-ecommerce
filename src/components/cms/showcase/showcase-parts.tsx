import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Pencil, Star } from "lucide-react";
import type { ReactNode } from "react";

import { SiteStateBadge, useSiteState } from "@/components/cms/publishing/site-state-badge";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { IconButton } from "@/components/shared/admin/icon-button";
import { SortableRow } from "@/components/cms/editor/sortable-list";
import { WhyDisabled } from "@/components/shared/admin/why-disabled";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { formatMoney } from "@/lib/shared/format";
import { setListingPublished } from "@/lib/cms/showcase/showcase.functions";
import {
  missingLabel,
  type Accent,
  type ListingKind,
  type ShowcaseProductRow,
} from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

const accentClass: Record<Accent, string> = {
  terracota: "bg-terracota",
  azul: "bg-azul",
  cacto: "bg-cacto",
  amarelo: "bg-amarelo",
  argila: "bg-argila",
};

/** A dot in one of the brand colours. */
export function AccentDot({ accent, className }: { accent: Accent; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-3 rounded-full", accentClass[accent], className)}
    />
  );
}

/**
 * Where an item stands on the site, always in words (not only colour), with the state words
 * every screen shares: off the site, entering at the next publication, on the air, or leaving at
 * the next one. Incomplete items say what is missing.
 */
export function ListingStatus({
  kind,
  id,
  published,
  active,
  missing,
  featured,
  notice,
}: {
  kind: ListingKind;
  id: string;
  /** Marked for the site. */
  published: boolean;
  /** Active in the ERP. */
  active: boolean;
  missing: string[];
  featured: boolean;
  /** A reason the item cannot be changed as usual (for example it is off in the ERP). */
  notice?: string | undefined;
}) {
  const state = useSiteState(kind, id, published, active);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <SiteStateBadge state={state} />
      {published && active && missing.length > 0 ? (
        <WarningTip
          tone="error"
          label={`Incompleto: falta ${missing.map(missingLabel).join(", ")}`}
        />
      ) : null}
      {notice ? <WarningTip label={notice} /> : null}
      {featured ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-amarelo/15 px-2 py-0.5 text-tinta">
          <Star className="size-3" aria-hidden />
          Destaque
        </span>
      ) : null}
    </div>
  );
}

/**
 * «No site» switch of a list row. Turning it on needs the item to be active in the ERP; turning
 * it off is always possible. Nothing reaches the site before «Publicar».
 */
export function PublishedSwitch({
  kind,
  id,
  name,
  published,
  active,
  onChanged,
}: {
  kind: ListingKind;
  id: string;
  name: string;
  published: boolean;
  active: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const { busy, run } = useServerAction();
  const blocked = !published && !active;
  const switchId = `on-site-${kind}-${id}`;

  return (
    <div className="flex min-h-11 items-center gap-2">
      <WhyDisabled reason={blocked ? "Só itens ativos no ERP podem entrar no site." : null}>
        <Switch
          id={switchId}
          checked={published}
          disabled={busy || blocked}
          onCheckedChange={(next) =>
            void run(() => setListingPublished({ data: { kind, id, published: next } }), {
              success: next
                ? `«${name}» entra no site na próxima publicação.`
                : `«${name}» sai do site na próxima publicação.`,
              after: onChanged,
            })
          }
        />
      </WhyDisabled>
      <Label htmlFor={switchId} className="text-xs font-normal text-muted-foreground">
        {published ? "Despublicar" : "Publicar"}
      </Label>
    </div>
  );
}

/** Move up/down in the order of the site (buttons, so it also works with the keyboard). */
export function OrderButtons({
  label,
  onMove,
  first,
  last,
  disabled,
}: {
  label: string;
  onMove: (direction: -1 | 1) => void;
  first: boolean;
  last: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="flex">
      <IconButton
        label={`Subir ${label}`}
        icon={ArrowUp}
        disabled={disabled || first}
        onClick={() => onMove(-1)}
      />
      <IconButton
        label={`Descer ${label}`}
        icon={ArrowDown}
        disabled={disabled || last}
        onClick={() => onMove(1)}
      />
    </div>
  );
}

const listingRowClass =
  "flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3";

/** How a row takes part in drag-and-drop: how many rows share the order, and whether it is locked. */
export type ListingSort = { count: number; disabled: boolean };

/** Row of a showcase list; with `sort` it can be dragged by its handle, shown first in the row. */
export function ListingRow({
  id,
  label,
  sort,
  children,
}: {
  id: string;
  label: string;
  sort?: ListingSort | undefined;
  children: (handle: ReactNode) => ReactNode;
}) {
  if (!sort) return <li className={listingRowClass}>{children(null)}</li>;
  return (
    <SortableRow
      as="li"
      id={id}
      label={label}
      disabled={sort.disabled}
      sortable={sort.count > 1}
      className={listingRowClass}
    >
      {children}
    </SortableRow>
  );
}

/** A product in a showcase list: picture, names, status, «No site» switch and edit link. */
export function ShowcaseProductItem({
  row,
  onChanged,
  showCollection = true,
  order,
  select,
  sort,
}: {
  row: ShowcaseProductRow;
  onChanged: () => void | Promise<void>;
  showCollection?: boolean;
  order?: React.ReactNode;
  /** Makes the row selectable (for actions on several products). */
  select?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Makes the row draggable (the products on the site, in the order of the site). */
  sort?: ListingSort | undefined;
}) {
  const title = row.title.pt || row.name;
  return (
    <ListingRow id={row.id} label={title} sort={sort}>
      {(handle) => (
        <>
          {handle}
          {select ? (
            <Checkbox
              checked={select.checked}
              onCheckedChange={(checked) => select.onChange(checked === true)}
              aria-label={`Selecionar ${title}`}
            />
          ) : null}
          <MediaThumb url={row.imageUrl} alt="" className="size-16 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 basis-56 space-y-1">
            <p className="truncate font-medium text-foreground">
              {title}
              {title !== row.name ? (
                <span className="font-normal text-muted-foreground"> · {row.name}</span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {row.artCode}
              {showCollection ? ` · ${row.collectionName ?? "Sem coleção"}` : ""}
              {row.showPrice && row.priceCents !== null
                ? ` · desde ${formatMoney(row.priceCents)} no site`
                : ""}
            </p>
            <ListingStatus
              kind="product"
              id={row.id}
              published={row.published}
              active={row.status === "active"}
              missing={row.missing}
              featured={row.featured}
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            {order}
            <PublishedSwitch
              kind="product"
              id={row.id}
              name={title}
              published={row.published}
              active={row.status === "active"}
              onChanged={onChanged}
            />
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/site/catalog/products/$productId" params={{ productId: row.id }}>
                <Pencil aria-hidden />
                Editar
              </Link>
            </Button>
          </div>
        </>
      )}
    </ListingRow>
  );
}
