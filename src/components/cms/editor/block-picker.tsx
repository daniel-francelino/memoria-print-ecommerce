import { Library, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import {
  COMPONENT_CATEGORIES,
  PAGE_COMPONENTS,
  type BlockDef,
  type ComponentCategory,
} from "@/lib/shared/content/blocks";
import type { SiteBlock } from "@/lib/shared/content/types";

import { componentIcon } from "./component-icons";

const norm = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Choose what to place on a page: a component (a new block, listed by category with what it is
 * for) or a shared block of the library (edited once, shown wherever it is placed).
 */
export function BlockPicker({
  open,
  onOpenChange,
  shared,
  placedIds,
  hasComponent,
  onPickComponent,
  onPickShared,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shared: (SiteBlock & { usedIn: number })[];
  /** Shared blocks already on this page (a page holds each once). */
  placedIds: Set<string>;
  /** Whether the page already has a component that only allows one. */
  hasComponent: (type: string) => boolean;
  onPickComponent: (type: string) => void;
  onPickShared: (blockId: string) => void;
  busy: boolean;
}) {
  const [query, setQuery] = useState("");
  const needle = norm(query.trim());

  const groups = useMemo(() => {
    const matches = (def: BlockDef) =>
      !needle || norm(`${def.label} ${def.description}`).includes(needle);
    return (Object.keys(COMPONENT_CATEGORIES) as ComponentCategory[])
      .map((category) => ({
        category,
        items: PAGE_COMPONENTS.filter((def) => def.category === category && matches(def)),
      }))
      .filter((group) => group.items.length > 0);
  }, [needle]);

  const libraryItems = shared.filter((block) => !needle || norm(block.name ?? "").includes(needle));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="size-5 text-muted-foreground" aria-hidden="true" />
            Adicionar um bloco
          </DialogTitle>
          <DialogDescription>
            Cada bloco é um componente: escolha o que quer na página e preencha-o depois.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Procurar blocos"
            placeholder="Procurar um bloco"
            className="h-11 pl-9 md:h-10"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <Tabs defaultValue="components">
          <TabsList>
            <TabsTrigger value="components" className="gap-2">
              <Plus className="size-4" aria-hidden="true" />
              Componentes
            </TabsTrigger>
            <TabsTrigger value="shared" className="gap-2">
              <Library className="size-4" aria-hidden="true" />
              Blocos partilhados
            </TabsTrigger>
          </TabsList>

          <TabsContent value="components" className="mt-4 space-y-6">
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum bloco corresponde à procura.</p>
            ) : null}
            {groups.map((group) => (
              <section key={group.category} className="space-y-2">
                <h3 className="text-sm font-semibold text-foreground">
                  {COMPONENT_CATEGORIES[group.category]}
                </h3>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {group.items.map((def) => {
                    const Icon = componentIcon(def.type);
                    const blocked = Boolean(def.singleton) && hasComponent(def.type);
                    return (
                      <li key={def.type}>
                        <button
                          type="button"
                          disabled={busy || blocked}
                          onClick={() => onPickComponent(def.type)}
                          className="flex h-full w-full items-start gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Icon
                            className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                            aria-hidden
                          />
                          <span className="min-w-0">
                            <span className="block font-medium text-foreground">{def.label}</span>
                            <span className="block text-xs text-muted-foreground">
                              {blocked ? "A página já tem este bloco." : def.description}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </TabsContent>

          <TabsContent value="shared" className="mt-4">
            {libraryItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {shared.length === 0
                  ? "Ainda não há blocos partilhados. Num bloco de uma página, use «Partilhar» para o pôr na biblioteca."
                  : "Nenhum bloco partilhado corresponde à procura."}
              </p>
            ) : (
              <ul className="space-y-2">
                {libraryItems.map((block) => {
                  const Icon = componentIcon(block.component);
                  const here = placedIds.has(block.id);
                  return (
                    <li
                      key={block.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3"
                    >
                      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="truncate font-medium text-foreground">{block.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {block.usedIn === 1
                            ? "Usado em 1 página"
                            : `Usado em ${block.usedIn} páginas`}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy || here}
                        onClick={() => onPickShared(block.id)}
                      >
                        <Plus aria-hidden />
                        {here ? "Já está nesta página" : "Usar nesta página"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
