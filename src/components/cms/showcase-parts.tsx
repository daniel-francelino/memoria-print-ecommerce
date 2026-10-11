import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Pencil, Star } from "lucide-react";

import { MediaThumb } from "@/components/media/media-thumb";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useServerAction } from "@/hooks/use-server-action";
import { formatMoney } from "@/lib/format";
import { setListingPublished } from "@/lib/site/showcase.functions";
import {
  missingLabel,
  type Accent,
  type ListingKind,
  type ShowcaseProductRow,
} from "@/lib/site/types";
import { cn } from "@/lib/utils";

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
 * Where an item stands on the site, always in words (not only colour): on/off the site, leaving
 * at the next publication (no longer active in the ERP), incomplete (with what is missing).
 */
export function ListingStatus({
  published,
  active,
  missing,
  featured,
}: {
  published: boolean;
  /** Active in the ERP. */
  active: boolean;
  missing: string[];
  featured: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {!published ? (
        <span className="rounded-full bg-areia-escura px-2 py-0.5 text-muted-foreground">
          Fora do site
        </span>
      ) : !active ? (
        <span className="rounded-full bg-argila/15 px-2 py-0.5 text-argila">
          Sai na próxima publicação
        </span>
      ) : (
        <span className="rounded-full bg-cacto px-2 py-0.5 text-primary-foreground">No site</span>
      )}
      {published && active && missing.length > 0 ? (
        <span className="rounded-full border border-destructive/40 px-2 py-0.5 text-destructive">
          Incompleto: falta {missing.map(missingLabel).join(", ")}
        </span>
      ) : null}
      {featured ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-amarelo/15 px-2 py-0.5 text-argila">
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
      <Switch
        id={switchId}
        checked={published}
        disabled={busy || blocked}
        aria-describedby={blocked ? `${switchId}-why` : undefined}
        onCheckedChange={(next) =>
          void run(() => setListingPublished({ data: { kind, id, published: next } }), {
            success: next
              ? `«${name}» entra no site na próxima publicação.`
              : `«${name}» sai do site na próxima publicação.`,
            after: onChanged,
          })
        }
      />
      <Label htmlFor={switchId} className="text-xs font-normal text-muted-foreground">
        No site
      </Label>
      {blocked ? (
        <span id={`${switchId}-why`} className="sr-only">
          Só itens ativos no ERP podem entrar no site.
        </span>
      ) : null}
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
    <div className="flex gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Subir ${label}`}
        disabled={disabled || first}
        onClick={() => onMove(-1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Descer ${label}`}
        disabled={disabled || last}
        onClick={() => onMove(1)}
      >
        <ArrowDown aria-hidden />
      </Button>
    </div>
  );
}

/** A product in a showcase list: picture, names, status, «No site» switch and edit link. */
export function ShowcaseProductItem({
  row,
  onChanged,
  showCollection = true,
  order,
}: {
  row: ShowcaseProductRow;
  onChanged: () => void | Promise<void>;
  showCollection?: boolean;
  order?: React.ReactNode;
}) {
  const title = row.title.pt || row.name;
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3">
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
    </li>
  );
}
