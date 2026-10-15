import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";

import { saveFairListingSchema } from "@/lib/shared/content/schemas";
import type { PublishedFair, SiteFairListing, Translatable } from "@/lib/shared/content/types";

const toListing = (row: Record<string, unknown>): SiteFairListing => ({
  fairId: row["fair_id"] as string,
  name: row["name"] as string,
  edition: (row["edition"] as string | null) ?? null,
  startsOn: (row["starts_on"] as string | null) ?? null,
  endsOn: (row["ends_on"] as string | null) ?? null,
  status: row["status"] as string,
  venue: (row["venue"] as string | null) ?? null,
  published: Boolean(row["published"]),
  place: (row["place"] as string | null) ?? null,
  note: row["note"] as Translatable,
  version: Number(row["version"] ?? 0),
  eligible: Boolean(row["eligible"]),
});

/**
 * The upcoming fairs as the next publication would put them on the site: marked, confirmed and
 * not ended (the same rule as `site_draft_snapshot`). Used by the preview of the new pages.
 */
export const publishedFairsFrom = (listings: SiteFairListing[]): PublishedFair[] =>
  listings
    .filter((item) => item.published && item.eligible && item.startsOn)
    .map((item) => ({
      id: item.fairId,
      name: [item.name, item.edition].filter(Boolean).join(" · "),
      startsOn: item.startsOn as string,
      endsOn: item.endsOn ?? (item.startsOn as string),
      place: item.place ?? item.venue ?? "",
      note: item.note,
    }));

/** Editions of the fair agenda that have not ended, and those already marked for the site. */
export const listSiteFairs = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ fairs: SiteFairListing[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("site_fairs_list");
    if (error) return fail(error, "Não foi possível carregar a agenda de feiras.");
    return { ok: true, fairs: ((data ?? []) as Record<string, unknown>[]).map(toListing) };
  },
);

export const saveSiteFairListing = createServerFn({ method: "POST" })
  .validator(saveFairListingSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.edit");
    if (!caller) return denied;
    const { data: version, error } = await caller.supabase.rpc("site_save_fair_listing", {
      p_fair: data.fairId,
      p_published: data.published,
      p_place: data.place,
      p_note: data.note,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar a feira.");
    return { ok: true, version: Number(version) };
  });
