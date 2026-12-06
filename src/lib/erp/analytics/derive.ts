import {
  RenderActor,
  RenderSource,
  type RenderKind,
} from "@/lib/shared/analytics/render-constants";
import type { ItemsReport, SourcesRow, TrafficRow } from "./traffic-types";

export const MIN_HUMAN_RENDERS = 20;
export const SMALL_CELL_LIMIT = 5;
export const RANKING_LIMIT = 5;
export const BASIS_POINTS = 10_000;

export const BOT_ACTORS: readonly RenderActor[] = [
  RenderActor.SearchBot,
  RenderActor.AiCrawler,
  RenderActor.AiUserFetch,
  RenderActor.AutomatedUnknown,
];

const isHuman = (actor: RenderActor) => actor === RenderActor.LikelyHuman;

export const ratioBps = (numerator: number, denominator: number): number | null =>
  denominator > 0 ? Math.round((numerator * BASIS_POINTS) / denominator) : null;

export const isSmallCell = (value: number) => value > 0 && value < SMALL_CELL_LIMIT;

export const sumOf = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);

export type ActorCounts = Record<RenderActor, number>;

const emptyActors = (): ActorCounts => ({
  [RenderActor.LikelyHuman]: 0,
  [RenderActor.SearchBot]: 0,
  [RenderActor.AiCrawler]: 0,
  [RenderActor.AiUserFetch]: 0,
  [RenderActor.AutomatedUnknown]: 0,
});

export type TrafficSummary = {
  total: number;
  human: number;
  bots: number;
  botShareBps: number | null;
  byActor: ActorCounts;
};

export const trafficSummaryOf = (rows: readonly TrafficRow[]): TrafficSummary => {
  const byActor = emptyActors();
  for (const row of rows) byActor[row.actor] += row.total;
  const human = byActor[RenderActor.LikelyHuman];
  const bots = sumOf(BOT_ACTORS.map((actor) => byActor[actor]));
  const total = human + bots;
  return { total, human, bots, botShareBps: ratioBps(bots, total), byActor };
};

export type DayRow = { day: string; human: number; bots: number; total: number };

export const dayRowsOf = (rows: readonly TrafficRow[]): DayRow[] => {
  const byDay = new Map<string, DayRow>();
  for (const row of rows) {
    const entry = byDay.get(row.day) ?? { day: row.day, human: 0, bots: 0, total: 0 };
    if (isHuman(row.actor)) entry.human += row.total;
    else entry.bots += row.total;
    entry.total += row.total;
    byDay.set(row.day, entry);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
};

export type GroupRow = { key: string; human: number; bots: number; total: number };

const groupOf = (rows: readonly TrafficRow[], keyOf: (row: TrafficRow) => string): GroupRow[] => {
  const groups = new Map<string, GroupRow>();
  for (const row of rows) {
    const key = keyOf(row);
    const entry = groups.get(key) ?? { key, human: 0, bots: 0, total: 0 };
    if (isHuman(row.actor)) entry.human += row.total;
    else entry.bots += row.total;
    entry.total += row.total;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
};

export const countryRowsOf = (rows: readonly TrafficRow[]) =>
  groupOf(rows, (row) => row.country_code);

export const kindRowsOf = (rows: readonly TrafficRow[]) => groupOf(rows, (row) => row.kind);

export const landingRowsOf = (rows: readonly TrafficRow[]): GroupRow[] =>
  groupOf(
    rows.filter((row) => isHuman(row.actor)),
    (row) => row.kind,
  );

export type CrawlerRow = { kind: RenderKind; byActor: ActorCounts; total: number };

export const crawlerRowsOf = (rows: readonly TrafficRow[]): CrawlerRow[] => {
  const byKind = new Map<RenderKind, CrawlerRow>();
  for (const row of rows) {
    if (isHuman(row.actor)) continue;
    const entry = byKind.get(row.kind) ?? { kind: row.kind, byActor: emptyActors(), total: 0 };
    entry.byActor[row.actor] += row.total;
    entry.total += row.total;
    byKind.set(row.kind, entry);
  }
  return [...byKind.values()].sort((a, b) => b.total - a.total || a.kind.localeCompare(b.kind));
};

export const botHitsOf = (rows: readonly TrafficRow[], kind: RenderKind) =>
  sumOf(rows.filter((row) => row.kind === kind && !isHuman(row.actor)).map((row) => row.total));

export type SourceClassRow = { source: RenderSource; total: number; shareBps: number | null };

export const sourceClassRowsOf = (rows: readonly SourcesRow[]): SourceClassRow[] => {
  const totals = new Map<RenderSource, number>();
  for (const row of rows) {
    if (row.source_class === RenderSource.Internal) continue;
    totals.set(row.source_class, (totals.get(row.source_class) ?? 0) + row.total);
  }
  const all = sumOf([...totals.values()]);
  return [...totals.entries()]
    .map(([source, total]) => ({ source, total, shareBps: ratioBps(total, all) }))
    .sort((a, b) => b.total - a.total || a.source.localeCompare(b.source));
};

export type SourceDetailRow = { label: string; source: RenderSource; total: number };

export const sourceHostRowsOf = (rows: readonly SourcesRow[]): SourceDetailRow[] => {
  const groups = new Map<string, SourceDetailRow>();
  for (const row of rows) {
    if (row.ref_host === "" || row.source_class === RenderSource.Internal) continue;
    const key = `${row.source_class}|${row.ref_host}`;
    const entry = groups.get(key) ?? { label: row.ref_host, source: row.source_class, total: 0 };
    entry.total += row.total;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
};

export const sourceUtmRowsOf = (
  rows: readonly SourcesRow[],
  joiner: string,
  none: string,
): SourceDetailRow[] => {
  const groups = new Map<string, SourceDetailRow>();
  for (const row of rows) {
    if (row.utm_source === "" && row.utm_medium === "") continue;
    const label = `${row.utm_source === "" ? none : row.utm_source}${joiner}${row.utm_medium === "" ? none : row.utm_medium}`;
    const key = `${row.source_class}|${label}`;
    const entry = groups.get(key) ?? { label, source: row.source_class, total: 0 };
    entry.total += row.total;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
};

export const ItemStep = {
  Render: "render",
  AddToBag: "add_to_bag",
  Started: "started",
  Paid: "paid",
} as const;
export type ItemStep = (typeof ItemStep)[keyof typeof ItemStep];

export const ItemFlag = {
  QuickAdd: "quick_add",
  BagBelowStarted: "bag_below_started",
  PaidAboveStarted: "paid_above_started",
} as const;
export type ItemFlag = (typeof ItemFlag)[keyof typeof ItemFlag];

export type ItemKind = "product" | "collection";

export type ItemRow = {
  kind: ItemKind;
  id: string;
  name: string;
  humanRenders: number;
  botRenders: number;
  addToBag: number;
  started: number;
  paid: number;
  bagBps: number | null;
  startedBps: number | null;
  paidBps: number | null;
  flags: ItemFlag[];
  eligible: boolean;
  exitStep: ItemStep | null;
};

type Counts = Pick<ItemRow, "humanRenders" | "addToBag" | "started" | "paid">;

const STEP_ORDER: readonly { step: ItemStep; value: (counts: Counts) => number }[] = [
  { step: ItemStep.Render, value: (counts) => counts.humanRenders },
  { step: ItemStep.AddToBag, value: (counts) => counts.addToBag },
  { step: ItemStep.Started, value: (counts) => counts.started },
  { step: ItemStep.Paid, value: (counts) => counts.paid },
];

export const flagsOf = (counts: Counts): ItemFlag[] => {
  const flags: ItemFlag[] = [];
  if (counts.addToBag > counts.humanRenders) flags.push(ItemFlag.QuickAdd);
  if (counts.started > counts.addToBag) flags.push(ItemFlag.BagBelowStarted);
  if (counts.paid > counts.started) flags.push(ItemFlag.PaidAboveStarted);
  return flags;
};

export const exitStepOf = (counts: Counts): ItemStep | null => {
  if (counts.humanRenders < MIN_HUMAN_RENDERS) return null;
  let best: { step: ItemStep; lossBps: number } | null = null;
  for (let index = 0; index < STEP_ORDER.length - 1; index += 1) {
    const from = STEP_ORDER[index];
    const to = STEP_ORDER[index + 1];
    if (!from || !to) continue;
    const previous = from.value(counts);
    const next = to.value(counts);
    if (previous <= 0 || next > previous) continue;
    const lossBps = BASIS_POINTS - Math.round((next * BASIS_POINTS) / previous);
    if (lossBps > 0 && (best === null || lossBps > best.lossBps)) {
      best = { step: from.step, lossBps };
    }
  }
  return best?.step ?? null;
};

const rowOf = (
  kind: ItemKind,
  id: string,
  name: string,
  counts: Counts,
  botRenders: number,
): ItemRow => ({
  kind,
  id,
  name,
  ...counts,
  botRenders,
  bagBps: ratioBps(counts.addToBag, counts.humanRenders),
  startedBps: ratioBps(counts.started, counts.addToBag),
  paidBps: ratioBps(counts.paid, counts.started),
  flags: kind === "product" ? flagsOf(counts) : [],
  eligible: counts.humanRenders >= MIN_HUMAN_RENDERS,
  exitStep: kind === "product" ? exitStepOf(counts) : null,
});

export type ItemsView = { products: ItemRow[]; collections: ItemRow[] };

export const itemsViewOf = (report: ItemsReport, removedName: string): ItemsView => {
  const renders = new Map<string, { human: number; bots: number }>();
  const bump = (key: string, actor: RenderActor, value: number) => {
    const entry = renders.get(key) ?? { human: 0, bots: 0 };
    if (isHuman(actor)) entry.human += value;
    else entry.bots += value;
    renders.set(key, entry);
  };
  for (const row of report.renders) {
    if (row.product_id) bump(`p:${row.product_id}`, row.actor, row.total);
    else if (row.collection_id) bump(`c:${row.collection_id}`, row.actor, row.total);
  }
  const bag = new Map(report.add_to_bag.map((entry) => [entry.product_id, entry.total]));
  const checkouts = new Map(report.checkouts.map((entry) => [entry.product_id, entry]));
  const names = new Map(report.products.map((product) => [product.id, product.name]));

  const productIds = new Set<string>([
    ...names.keys(),
    ...bag.keys(),
    ...checkouts.keys(),
    ...[...renders.keys()].filter((key) => key.startsWith("p:")).map((key) => key.slice(2)),
  ]);
  const products = [...productIds].map((id) => {
    const seen = renders.get(`p:${id}`) ?? { human: 0, bots: 0 };
    const started = checkouts.get(id);
    return rowOf(
      "product",
      id,
      names.get(id) ?? removedName,
      {
        humanRenders: seen.human,
        addToBag: bag.get(id) ?? 0,
        started: started?.started ?? 0,
        paid: started?.paid ?? 0,
      },
      seen.bots,
    );
  });
  const collections = report.collections.map((collection) => {
    const seen = renders.get(`c:${collection.id}`) ?? { human: 0, bots: 0 };
    return rowOf(
      "collection",
      collection.id,
      collection.name,
      { humanRenders: seen.human, addToBag: 0, started: 0, paid: 0 },
      seen.bots,
    );
  });
  const byName = (a: ItemRow, b: ItemRow) =>
    b.humanRenders - a.humanRenders || a.name.localeCompare(b.name);
  return { products: products.sort(byName), collections: collections.sort(byName) };
};

export type Rankings = { works: ItemRow[]; weak: ItemRow[]; hasEligible: boolean };

export const rankingsOf = (items: readonly ItemRow[]): Rankings => {
  const eligible = items.filter((item) => item.eligible);
  const works = eligible
    .filter((item) => item.paid > 0 || item.addToBag > 0)
    .sort(
      (a, b) =>
        b.paid - a.paid ||
        b.addToBag - a.addToBag ||
        b.humanRenders - a.humanRenders ||
        a.name.localeCompare(b.name),
    )
    .slice(0, RANKING_LIMIT);
  const weak = eligible
    .filter((item) => item.paid === 0)
    .sort(
      (a, b) =>
        b.humanRenders - a.humanRenders || a.addToBag - b.addToBag || a.name.localeCompare(b.name),
    )
    .slice(0, RANKING_LIMIT);
  return { works, weak, hasEligible: eligible.length > 0 };
};

export const hasDataQualityFlag = (items: readonly ItemRow[]) =>
  items.some((item) => item.flags.includes(ItemFlag.PaidAboveStarted));

export type BotItemRow = {
  id: string;
  name: string;
  kind: ItemKind;
  byActor: ActorCounts;
  total: number;
};

export const botItemRowsOf = (report: ItemsReport, removedName: string): BotItemRow[] => {
  const names = new Map<string, { name: string; kind: ItemKind }>();
  for (const product of report.products)
    names.set(product.id, { name: product.name, kind: "product" });
  for (const collection of report.collections) {
    names.set(collection.id, { name: collection.name, kind: "collection" });
  }
  const groups = new Map<string, BotItemRow>();
  for (const row of report.renders) {
    if (isHuman(row.actor)) continue;
    const kind: ItemKind = row.product_id ? "product" : "collection";
    const id = row.product_id ?? row.collection_id;
    if (!id) continue;
    const key = `${kind}:${id}`;
    const entry = groups.get(key) ?? {
      id,
      kind,
      name: names.get(id)?.name ?? removedName,
      byActor: emptyActors(),
      total: 0,
    };
    entry.byActor[row.actor] += row.total;
    entry.total += row.total;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
};
