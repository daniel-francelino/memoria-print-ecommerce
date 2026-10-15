import type { ChangeKey, SettingKey, SiteIssue } from "@/lib/shared/content/types";

export type SettingsTab = "contacts" | "languages" | "messages" | "announcement";

/** Where each settings group is edited. */
export const settingLocation = (
  group: SettingKey,
): { to: "/admin/site/seo" } | { to: "/admin/site/settings"; search: { tab: SettingsTab } } => {
  switch (group) {
    case "seo_defaults":
      return { to: "/admin/site/seo" };
    case "contacts":
    case "social":
      return { to: "/admin/site/settings", search: { tab: "contacts" } };
    case "languages":
      return { to: "/admin/site/settings", search: { tab: "languages" } };
    case "message_templates":
      return { to: "/admin/site/settings", search: { tab: "messages" } };
    case "announcement":
      return { to: "/admin/site/settings", search: { tab: "announcement" } };
  }
};

export type CatalogTab = "collections" | "products";

/** Where each kind of change is edited. */
export const changeLocation = (key: ChangeKey) => {
  if (key === "showcase_collections") {
    return { to: "/admin/site/catalog", search: { tab: "collections" as CatalogTab } } as const;
  }
  if (key === "showcase_products") {
    return { to: "/admin/site/catalog", search: { tab: "products" as CatalogTab } } as const;
  }
  if (key === "media") return { to: "/admin/site/media" } as const;
  if (key === "redirects") return { to: "/admin/site/redirects" } as const;
  if (key === "pages") return { to: "/admin/site/pages" } as const;
  if (key === "menus") return { to: "/admin/site/menus" } as const;
  if (key === "layouts") return { to: "/admin/site/layouts" } as const;
  if (key === "fairs") return { to: "/admin/site/fairs" } as const;
  return settingLocation(key);
};

/** Where an issue is fixed: the item it is about, or the group it belongs to. */
export const issueLocation = (issue: SiteIssue) => {
  const item = issue.item;
  if (item?.kind === "collection") {
    return {
      to: "/admin/site/catalog/collections/$collectionId",
      params: { collectionId: item.id },
    } as const;
  }
  if (item?.kind === "product") {
    return {
      to: "/admin/site/catalog/products/$productId",
      params: { productId: item.id },
    } as const;
  }
  if (item?.kind === "block") {
    return {
      to: "/admin/site/pages/$pageId",
      params: { pageId: item.pageId },
      search: { block: item.blockId },
    } as const;
  }
  if (item?.kind === "page") {
    return {
      to: "/admin/site/pages/$pageId",
      params: { pageId: item.pageId },
      search: {},
    } as const;
  }
  if (item?.kind === "menu") {
    return { to: "/admin/site/menus/$menuId", params: { menuId: item.id } } as const;
  }
  if (item?.kind === "layout") {
    return { to: "/admin/site/layouts/$layoutId", params: { layoutId: item.id } } as const;
  }
  if (item?.kind === "fair") return { to: "/admin/site/fairs" } as const;
  return changeLocation(issue.group);
};
