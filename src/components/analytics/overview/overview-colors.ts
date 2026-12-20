import { RenderActor, RenderKind, RenderSource } from "@/lib/shared/analytics/render-constants";

export const OverviewColor = {
  Human: "var(--azul)",
  Bot: "var(--argila)",
  Good: "var(--cacto)",
  Neutral: "var(--tinta-suave)",
  Danger: "var(--terracota-escura)",
  Track: "var(--areia-escura)",
  Accent: "var(--amarelo)",
} as const;

export const SOURCE_COLOR: Record<RenderSource, string> = {
  [RenderSource.Direct]: OverviewColor.Human,
  [RenderSource.Referral]: OverviewColor.Bot,
  [RenderSource.Search]: OverviewColor.Good,
  [RenderSource.Social]: OverviewColor.Accent,
  [RenderSource.AiAssistant]: OverviewColor.Danger,
  [RenderSource.Messaging]: OverviewColor.Neutral,
  [RenderSource.Paid]: OverviewColor.Danger,
  [RenderSource.Internal]: OverviewColor.Track,
};

export const ACTOR_COLOR: Record<RenderActor, string> = {
  [RenderActor.LikelyHuman]: OverviewColor.Human,
  [RenderActor.SearchBot]: OverviewColor.Human,
  [RenderActor.AiCrawler]: OverviewColor.Good,
  [RenderActor.AiUserFetch]: OverviewColor.Accent,
  [RenderActor.AutomatedUnknown]: OverviewColor.Neutral,
};

export const KIND_COLOR: Record<RenderKind, string> = {
  [RenderKind.Product]: OverviewColor.Good,
  [RenderKind.Collection]: OverviewColor.Bot,
  [RenderKind.CollectionIndex]: OverviewColor.Bot,
  [RenderKind.Home]: OverviewColor.Human,
  [RenderKind.CmsPage]: OverviewColor.Human,
  [RenderKind.Noindex]: OverviewColor.Neutral,
  [RenderKind.NotFound]: OverviewColor.Danger,
  [RenderKind.Other]: OverviewColor.Track,
};

export const FUNNEL_COLOR: Record<string, string> = {
  bag: OverviewColor.Human,
  checkout: OverviewColor.Human,
  paid: OverviewColor.Good,
};
