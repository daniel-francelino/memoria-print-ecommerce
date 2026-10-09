import type { ChangeKey, SettingKey, SiteIssue } from "./types";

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
  if (issue.item?.kind === "product") {
    return {
      to: "/admin/site/catalog/products/$productId",
      params: { productId: issue.item.id },
    } as const;
  }
  return changeLocation(issue.group);
};
