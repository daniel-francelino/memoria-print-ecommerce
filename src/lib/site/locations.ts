import type { SettingKey } from "./types";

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
