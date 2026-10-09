import type { ChangeKey, SettingKey, SiteIssue } from "./types";

export type SettingsTab = "contacts" | "languages" | "messages" | "announcement";

/** Where each settings group is edited. */
export const settingLocation = (
  group: SettingKey,
):
  | { to: "/admin/site/seo" }
  | { to: "/admin/site/navigation" }
  | { to: "/admin/site/settings"; search: { tab: SettingsTab } } => {
  switch (group) {
    case "navigation":
    case "footer":
    case "labels":
      return { to: "/admin/site/navigation" };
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
  if (key === "pages_home" || key === "pages_catalog") {
    return {
      to: "/admin/site/pages/$pageKey",
      params: { pageKey: key === "pages_home" ? "home" : "catalog" },
      search: {},
    } as const;
  }
  return settingLocation(key);
};

/** Where an issue is fixed: the showcase item it is about, or the group it belongs to. */
export const issueLocation = (issue: SiteIssue) => {
  if (issue.item?.kind === "collection") {
    return {
      to: "/admin/site/catalog/collections/$collectionId",
      params: { collectionId: issue.item.id },
    } as const;
  }
  if (issue.item?.kind === "block") {
    return {
      to: "/admin/site/pages/$pageKey",
      params: { pageKey: issue.item.page },
      search: { block: issue.item.type },
    } as const;
  }
  if (issue.item?.kind === "product") {
    return {
      to: "/admin/site/catalog/products/$productId",
      params: { productId: issue.item.id },
    } as const;
  }
  return changeLocation(issue.group);
};
