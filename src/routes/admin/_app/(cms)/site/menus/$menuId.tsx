import { useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Eye,
  EyeOff,
  ListTree,
  Plus,
  Trash2,
  Undo2,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import type { z } from "zod";

import { TextField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { LinkPicker, describeLink, useLinkTargets } from "@/components/cms/menus/link-picker";
import { LoaderError } from "@/components/cms/common/loader-error";
import { SortableList, SortableRow, useSortableOrder } from "@/components/cms/editor/sortable-list";
import { PreviewFrame } from "@/components/cms/publishing/preview-frame";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { Button } from "@/components/shared/ui/button";
import { translatableErrors, useCmsForm } from "@/hooks/cms/settings/use-setting-form";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import type { Link } from "@/lib/shared/content/link";
import { getSiteMenu, saveSiteMenu } from "@/lib/cms/menus/menus.functions";
import { listSitePages } from "@/lib/cms/pages/pages.functions";
import type { RenderModel } from "@/lib/shared/content/render-model";
import { getRenderModel } from "@/lib/cms/publishing/render.functions";
import { saveMenuSchema } from "@/lib/shared/content/schemas";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import { emptyTranslatable, type SiteMenu, type SiteMenuItem } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

export const Route = createFileRoute("/admin/_app/(cms)/site/menus/$menuId")({
  head: adminHead("Editar menu do site"),
  beforeLoad: ({ context, params }) => {
    requireAction(context, "site.view");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.menuId)) {
      throw notFound();
    }
  },
  loader: async ({ params }) => {
    const [menu, settings, pages] = await Promise.all([
      getSiteMenu({ data: { menuId: params.menuId } }),
      getSiteSettings(),
      listSitePages(),
    ]);
    return { menu, settings, pages };
  },
  pendingComponent: () => <PageSkeleton rows={4} />,
  component: MenuEditor,
});

const formSchema = saveMenuSchema.omit({ menuId: true, version: true });
type Value = z.infer<typeof formSchema>;
type Item = Value["items"][number];

// A menu is stored flat (children right after their parent); these work on it as a tree.
const rootsOf = (items: Item[]) => items.filter((item) => !item.parentId);
const childrenOf = (items: Item[], id: string) => items.filter((item) => item.parentId === id);
const flatten = (roots: { item: Item; children: Item[] }[]): Item[] =>
  roots.flatMap((root) => [root.item, ...root.children]);
const toTree = (items: Item[]) =>
  rootsOf(items).map((item) => ({ item, children: childrenOf(items, item.id) }));

function MenuEditor() {
  const { menu, settings, pages } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const canEdit = can(auth, "site.menus");

  if (!menu.ok || !settings.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Menu"
          breadcrumbs={[
            { label: "Site", to: "/admin/site" },
            { label: "Menus", to: "/admin/site/menus" },
            { label: "Menu" },
          ]}
        />
        <LoaderError
          title="Não foi possível abrir o menu"
          message={!menu.ok ? menu.message : !settings.ok ? settings.message : ""}
        />
      </div>
    );
  }

  const home = pages.ok ? pages.structure.pages.find((page) => page.systemKey === "home") : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title={menu.menu.name}
        description="Os links do menu, pela ordem em que aparecem. Cada link tem texto em cada idioma e um destino."
        breadcrumbs={[
          { label: "Site", to: "/admin/site" },
          { label: "Menus", to: "/admin/site/menus" },
          { label: menu.menu.name },
        ]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />
      <MenuForm
        key={menu.menu.version}
        menu={menu.menu}
        active={settings.settings.languages.value.active}
        canEdit={canEdit}
        homeId={home?.id ?? null}
      />
    </div>
  );
}

function MenuForm({
  menu,
  active,
  canEdit,
  homeId,
}: {
  menu: SiteMenu;
  active: ("pt" | "en" | "es")[];
  canEdit: boolean;
  homeId: string | null;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const targets = useLinkTargets();
  const form = useCmsForm<Value, Value>({
    initial: {
      name: menu.name,
      items: menu.items.map((item) => ({
        id: item.id,
        parentId: item.parentId,
        label: item.label,
        link: item.link as Link,
        visible: item.visible,
      })),
    },
    schema: formSchema as never,
    save: (value) => saveSiteMenu({ data: { ...value, menuId: menu.id, version: menu.version } }),
  });
  const disabled = !canEdit || form.busy;
  const items = form.value.items;
  const tree = toTree(items);
  const rootOrder = useSortableOrder({
    list: tree,
    idOf: (root) => root.item.id,
    onChange: (next) => set(flatten(next)),
  });
  const indexOf = (id: string) => items.findIndex((item) => item.id === id);
  const set = (next: Item[]) => form.update({ items: next });
  const patch = (id: string, change: Partial<Item>) =>
    set(items.map((item) => (item.id === id ? { ...item, ...change } : item)));

  // The preview: the home page with this menu replaced by what is on the screen.
  const model = useQuery({
    queryKey: ["site-render-model", homeId ?? "", menu.version],
    queryFn: () => getRenderModel({ data: { pageId: homeId ?? "" } }),
    enabled: Boolean(homeId),
  });
  const previewModel = useMemo<RenderModel | null>(() => {
    if (!model.data?.ok) return null;
    const base = model.data.model;
    return {
      ...base,
      site: {
        ...base.site,
        menus: {
          ...base.site.menus,
          [menu.id]: items
            .filter((item) => item.visible)
            .map((item) => ({
              id: item.id,
              parentId: item.parentId,
              label: item.label,
              link: item.link,
            })),
        },
      },
    };
  }, [model.data, items, menu.id]);

  function add(parentId: string | null) {
    const id = crypto.randomUUID();
    const created: Item = {
      id,
      parentId,
      label: emptyTranslatable(),
      link: { kind: "page", pageId: "" },
      visible: true,
    };
    if (!parentId) {
      set([...items, created]);
    } else {
      let last = -1;
      items.forEach((item, position) => {
        if (item.id === parentId || item.parentId === parentId) last = position;
      });
      set([...items.slice(0, last + 1), created, ...items.slice(last + 1)]);
    }
    setOpenId(id);
  }

  /** An item becomes a sub-link of the one above it (only when it has no sub-links of its own). */
  function indent(id: string) {
    const roots = tree;
    const at = roots.findIndex((root) => root.item.id === id);
    const previous = roots[at - 1];
    const current = roots[at];
    if (!current || !previous || current.children.length > 0) return;
    const next = roots
      .filter((root) => root.item.id !== id)
      .map((root) =>
        root.item.id === previous.item.id
          ? {
              ...root,
              children: [...root.children, { ...current.item, parentId: previous.item.id }],
            }
          : root,
      );
    set(flatten(next));
  }

  function outdent(id: string) {
    const item = items[indexOf(id)];
    if (!item?.parentId) return;
    const next: { item: Item; children: Item[] }[] = [];
    for (const root of tree) {
      const rest = root.children.filter((child) => child.id !== id);
      next.push({ ...root, children: rest });
      if (root.item.id === item.parentId)
        next.push({ item: { ...item, parentId: null }, children: [] });
    }
    set(flatten(next));
  }

  function remove(id: string) {
    set(items.filter((item) => item.id !== id && item.parentId !== id));
    if (openId === id) setOpenId(null);
  }

  const errorOf = (index: number, field: "label" | "link") =>
    field === "link"
      ? Object.entries(form.errors).find(([path]) => path.startsWith(`items.${index}.link`))?.[1]
      : undefined;

  type Nav = { first: boolean; last: boolean; onStep: (direction: -1 | 1) => void };
  const card = (item: Item, index: number, child: boolean, handle: ReactNode, nav: Nav) => {
    const open = openId === item.id;
    const labelErrors = translatableErrors(form.errors, `items.${index}.label`);
    const hasError = Object.keys(labelErrors).length > 0 || Boolean(errorOf(index, "link"));
    return (
      <div
        className={cn(
          "rounded-xl border bg-card",
          hasError ? "border-destructive" : "border-border",
        )}
      >
        <div className="flex flex-wrap items-center gap-1 p-1 pl-2">
          {canEdit ? handle : null}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpenId(open ? null : item.id)}
            className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {open ? (
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
            {child ? (
              <CornerDownRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : null}
            <span
              className={cn(
                "truncate font-medium",
                !item.visible && "text-muted-foreground line-through",
              )}
            >
              {item.label.pt.trim() || "(sem texto)"}
            </span>
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">
              → {describeLink(item.link, targets.data?.ok ? targets.data.targets : null)}
            </span>
          </button>
          {canEdit ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Subir ${item.label.pt || "link"}`}
                disabled={disabled || nav.first}
                onClick={() => nav.onStep(-1)}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Descer ${item.label.pt || "link"}`}
                disabled={disabled || nav.last}
                onClick={() => nav.onStep(1)}
              >
                <ArrowDown aria-hidden />
              </Button>
              {child ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Passar para o primeiro nível"
                  title="Passar para o primeiro nível"
                  disabled={disabled}
                  onClick={() => outdent(item.id)}
                >
                  <Undo2 aria-hidden />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Tornar sub-link do link de cima"
                  title="Tornar sub-link do link de cima"
                  disabled={disabled}
                  onClick={() => indent(item.id)}
                >
                  <CornerDownRight aria-hidden />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={item.visible ? "Ocultar o link" : "Mostrar o link"}
                disabled={disabled}
                onClick={() => patch(item.id, { visible: !item.visible })}
              >
                {item.visible ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Excluir ${item.label.pt || "link"}`}
                disabled={disabled}
                onClick={() => remove(item.id)}
              >
                <Trash2 aria-hidden />
              </Button>
            </>
          ) : null}
        </div>
        {open ? (
          <div className="space-y-4 border-t border-border p-4">
            <TranslatableField
              id={`menu-item-${item.id}`}
              label="Texto do link"
              required
              maxLength={60}
              value={item.label}
              onChange={(lang, text) => patch(item.id, { label: { ...item.label, [lang]: text } })}
              activeLanguages={active}
              errors={labelErrors}
              disabled={disabled}
            />
            <LinkPicker
              id={`menu-link-${item.id}`}
              label="Para onde leva"
              value={item.link}
              onChange={(link) => link && patch(item.id, { link })}
              activeLanguages={active}
              error={errorOf(index, "link")}
              disabled={disabled}
            />
            {!child ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => add(item.id)}
              >
                <Plus aria-hidden />
                Acrescentar um sub-link
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <SettingFormCard
        form={form}
        icon={ListTree}
        title="Links do menu"
        description="Até dois níveis. Um link sem destino válido bloqueia a publicação."
        canEdit={canEdit}
        languages={active}
        readOnlyText="Somente leitura: seu perfil não permite editar os menus."
      >
        <TextField
          id="menu-name"
          label="Nome do menu"
          required
          value={form.value.name}
          onValueChange={(name) => form.update({ name })}
          maxLength={80}
          error={form.errors["name"]}
          disabled={disabled}
        />
        {items.length === 0 ? (
          <p className="rounded-xl bg-areia-clara px-3 py-4 text-sm text-muted-foreground">
            O menu ainda não tem links.
          </p>
        ) : (
          <SortableList order={rootOrder} as="ul">
            {tree.map((root) => {
              const at = rootOrder.ids.indexOf(root.item.id);
              return (
                <SortableRow
                  key={root.item.id}
                  as="li"
                  id={root.item.id}
                  label={root.item.label.pt || "link"}
                  disabled={disabled}
                  sortable={tree.length > 1}
                >
                  {(handle) => (
                    <>
                      {card(root.item, indexOf(root.item.id), false, handle, {
                        first: at === 0,
                        last: at === tree.length - 1,
                        onStep: (direction) => rootOrder.step(at, direction),
                      })}
                      {root.children.length > 0 ? (
                        <ChildList
                          kids={root.children}
                          disabled={disabled}
                          onChange={(next) =>
                            set(
                              flatten(
                                tree.map((entry) =>
                                  entry.item.id === root.item.id
                                    ? { ...entry, children: next }
                                    : entry,
                                ),
                              ),
                            )
                          }
                          renderCard={(child, handleChild, nav) =>
                            card(child, indexOf(child.id), true, handleChild, nav)
                          }
                        />
                      ) : null}
                    </>
                  )}
                </SortableRow>
              );
            })}
          </SortableList>
        )}
        {form.errors["items"] ? (
          <p className="text-xs text-destructive">{form.errors["items"]}</p>
        ) : null}
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={disabled || items.length >= 60}
            onClick={() => add(null)}
          >
            <Plus aria-hidden />
            Adicionar link
          </Button>
          <span className="text-xs text-muted-foreground">{items.length} de 60</span>
        </div>
      </SettingFormCard>

      {homeId ? (
        <div className="xl:sticky xl:top-20 xl:h-fit">
          <PreviewFrame
            pageId={homeId}
            model={previewModel}
            activeLanguages={active}
            note="A página inicial com o menu como está no ecrã, mesmo sem salvar. Só aparece onde um cabeçalho ou rodapé o usa."
          />
        </div>
      ) : null}
    </div>
  );
}

/** The sub-links of a link: dragged and moved among themselves. */
function ChildList({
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
