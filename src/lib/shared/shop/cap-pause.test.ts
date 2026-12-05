import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dbErrorMessage } from "@/lib/shared/auth/errors";
import {
  PublicQuoteBlocker,
  SHOP_CAP_REACHED_MESSAGE,
  publicBlockerMessage,
} from "@/lib/shared/markets/quote-types";
import { storePauseInput } from "@/lib/shared/shop/schemas";

const MIGRATION = "supabase/migrations/20270121000100_shop_cap_pause.sql";

describe("L51 cap and pause", () => {
  it("shows the cap in brand tone, without sales wording", () => {
    const text = publicBlockerMessage(PublicQuoteBlocker.CapReached, 10);
    expect(text).toBe(SHOP_CAP_REACHED_MESSAGE);
    expect(text).not.toMatch(/compre|promoção|exclusivo/i);
  });

  it("has a pt-BR message for the cap_reached code", () => {
    expect(dbErrorMessage("cap_reached")).toBe(SHOP_CAP_REACHED_MESSAGE);
  });

  it("validates the store pause input", () => {
    expect(storePauseInput.safeParse({ paused: true, reason: " feira ", version: 1 }).success).toBe(
      true,
    );
    expect(storePauseInput.safeParse({ paused: true, reason: "  ", version: 1 }).success).toBe(
      false,
    );
    expect(
      storePauseInput.safeParse({ paused: true, reason: "x".repeat(301), version: 1 }).success,
    ).toBe(false);
    expect(storePauseInput.safeParse({ paused: true, reason: "ok", version: 0 }).success).toBe(
      false,
    );
  });

  it("keeps the SQL guarded: shop.manage, search_path, explicit grants", () => {
    const sql = readFileSync(MIGRATION, "utf8").split(String.fromCharCode(13)).join("");
    expect(sql).toContain("has_action('shop.manage')");
    expect(sql).toContain("'cap_reached'");
    expect(sql.match(/set search_path = public, pg_temp/g)?.length).toBe(4);
    expect(sql).toContain(
      "grant execute on function public.shop_store_pause_set(boolean, text, int) to authenticated",
    );
    expect(sql).toContain(
      "revoke all on function public.shop_market_cap_reached(uuid) from public, anon, authenticated, service_role",
    );
  });
});
