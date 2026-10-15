import { Link } from "@tanstack/react-router";
import { Check, Folders, Link2 } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import { SectionCard } from "@/components/shared/admin/section-card";

/**
 * Stays at the bottom of the library while files are being collected into a virtual folder: shows
 * which one, how many files it has, and finishes (or shares) from there.
 */
export function CollectBar({
  folder,
  count,
  exposed,
  onShare,
  onDone,
}: {
  folder: { id: string; name: string };
  count: number;
  /** The virtual folder has an active share link: what is added becomes visible through it. */
  exposed: boolean;
  /** Without it (no permission to share) the button is left out. */
  onShare?: (() => void) | undefined;
  onDone: () => void;
}) {
  return (
    <SectionCard
      padding="xs"
      as="div"
      className="sticky bottom-4 z-20 mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 shadow-lg"
      role="region"
      aria-label="Recolha para pasta virtual"
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Folders className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">A recolher para «{folder.name}»</span>
          <span className="shrink-0 font-normal text-muted-foreground">
            {count === 1 ? "1 arquivo" : `${count} arquivos`}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          Use o botão + nos arquivos. Pode abrir outras pastas à vontade.
          {exposed ? " Esta pasta virtual tem um link ativo: o que juntar fica acessível." : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/media/virtual/$folderId" params={{ folderId: folder.id }}>
            Abrir pasta
          </Link>
        </Button>
        {onShare ? (
          <Button type="button" variant="outline" size="sm" onClick={onShare}>
            <Link2 aria-hidden="true" />
            Compartilhar
          </Button>
        ) : null}
        <Button type="button" size="sm" onClick={onDone}>
          <Check aria-hidden="true" />
          Concluir
        </Button>
      </div>
    </SectionCard>
  );
}
