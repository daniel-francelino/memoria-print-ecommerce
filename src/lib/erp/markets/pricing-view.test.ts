import { describe, expect, it } from "vitest";
import {
  blocksActivation,
  economicsHeadline,
  economicsRows,
  economicsTone,
  formatCostOrPending,
  formatMoneyIn,
  parseEconomicsPayload,
  priceDialogText,
  priceEditPolicy,
  shortfallMessage,
} from "@/lib/erp/markets/pricing-view";
import { EconomicsStatus } from "@/lib/shared/markets/pricing-types";
import { MarketState } from "@/lib/shared/markets/types";
import type { MarketEconomicsView } from "@/lib/erp/markets/pricing-types";

const base: MarketEconomicsView = {
  status: EconomicsStatus.Ok,
  currency: "EUR",
  priceCents: 2000,
  totalCents: 2500,
  productCents: 900,
  shippingCents: 500,
  shippingMode: "quoted",
  shippingChargedCents: 500,
  shippingRateCents: null,
  costCents: 900,
  taxStatus: "not_modeled",
  feeCents: 80,
  feeMethod: "card",
  marginRequiredCents: 400,
  marginCents: 1020,
  minPriceCents: 1500,
  shortfallCents: 0,
  quoteEnvironment: "production",
  quoteSource: "provider",
};

const payload = {
  status: "ok",
  currency: "EUR",
  price_cents: 2000,
  total_cents: 2500,
  product_cents: 900,
  shipping_cents: 500,
  shipping_mode: "quoted",
  shipping_charged_cents: 500,
  shipping_rate_cents: null,
  cost_cents: 900,
  tax_status: "not_modeled",
  tax_cents: null,
  fee_cents: 80,
  fee_method: "card",
  margin_required_cents: 400,
  margin_cents: 1020,
  min_price_cents: 1500,
  shortfall_cents: 0,
  quote_id: 7,
  quote_environment: "production",
  quote_source: "provider",
};

const text = (value: string) => value.replace(/\s/g, " ");

describe("formatMoneyIn", () => {
  it("formats cents in the given currency", () => {
    expect(text(formatMoneyIn(1234, "EUR"))).toContain("12,34");
    expect(formatMoneyIn(1234, "EUR")).toContain("€");
    expect(formatMoneyIn(1234, "GBP")).toContain("£");
  });

  it("falls back for invalid currency codes", () => {
    expect(formatMoneyIn(1234, "??")).toBe("12.34 ??");
  });
});

describe("formatCostOrPending", () => {
  it("never shows zero for unknown cost", () => {
    expect(formatCostOrPending(null, "EUR")).toBe("Por apurar");
    expect(text(formatCostOrPending(0, "EUR"))).toContain("0,00");
  });
});

describe("shortfallMessage", () => {
  it("states the missing amount and the minimum price", () => {
    const message = text(
      shortfallMessage({ shortfallCents: 250, minPriceCents: 1750, currency: "EUR" }),
    );
    expect(message).toContain("Faltam");
    expect(message).toContain("2,50");
    expect(message).toContain("17,50");
  });
});

describe("economicsHeadline", () => {
  it("shows the shortfall when below minimum", () => {
    const eco = {
      ...base,
      status: EconomicsStatus.BelowMinimum,
      priceCents: 1000,
      shortfallCents: 500,
    };
    expect(economicsHeadline(eco)).toContain("Faltam");
  });

  it("shows the blocking reason for sandbox, manual, stale, cost unknown and margin unset", () => {
    const of = (status: EconomicsStatus) => economicsHeadline({ ...base, status });
    expect(of(EconomicsStatus.QuoteSandbox)).toContain("sandbox");
    expect(of(EconomicsStatus.QuoteManual)).toContain("manual");
    expect(of(EconomicsStatus.QuoteStale)).toContain("vencida");
    expect(of(EconomicsStatus.CostUnknown)).toContain("Custo por apurar");
    expect(of(EconomicsStatus.MarginUnset)).toContain("margem mínima");
    expect(of(EconomicsStatus.CurrencyMismatch)).toContain("moeda");
  });

  it("has no headline when ok", () => {
    expect(economicsHeadline(base)).toBeNull();
  });
});

describe("economicsRows", () => {
  it("lists cost, shipping, fee, margin and minimum price", () => {
    const labels = economicsRows(base).map((row) => row.label);
    expect(labels).toContain("Custo do produto");
    expect(labels).toContain("Preço mínimo");
    expect(labels).toContain("Margem exigida");
    expect(labels).not.toContain("Faltam");
  });

  it("shows pending for unknown cost and adds the shortfall row", () => {
    const rows = economicsRows({
      ...base,
      status: EconomicsStatus.CostUnknown,
      productCents: null,
      shippingCents: null,
    });
    expect(rows.find((row) => row.label === "Custo do produto")?.value).toBe("Por apurar");
    expect(rows.find((row) => row.label === "Frete (cotação)")?.value).toBe("Por apurar");

    const below = economicsRows({
      ...base,
      status: EconomicsStatus.BelowMinimum,
      shortfallCents: 300,
    });
    expect(below.some((row) => row.label === "Faltam")).toBe(true);
  });

  it("shows a label when the price is unset", () => {
    const rows = economicsRows({ ...base, status: EconomicsStatus.PriceUnknown, priceCents: null });
    expect(rows[0]?.value).toBe("Não definido");
  });
});

describe("economicsTone and blocksActivation", () => {
  it("maps statuses to tones", () => {
    expect(economicsTone(EconomicsStatus.Ok)).toBe("success");
    expect(economicsTone(EconomicsStatus.BelowMinimum)).toBe("negative");
    expect(economicsTone(EconomicsStatus.QuoteSandbox)).toBe("warning");
    expect(economicsTone(EconomicsStatus.PriceUnknown)).toBe("neutral");
  });

  it("blocks everything except ok", () => {
    expect(blocksActivation(EconomicsStatus.Ok)).toBe(false);
    expect(blocksActivation(EconomicsStatus.PriceUnknown)).toBe(true);
    expect(blocksActivation(EconomicsStatus.BelowMinimum)).toBe(true);
  });
});

describe("priceEditPolicy", () => {
  it("locks the active price in pilot and open markets", () => {
    expect(priceEditPolicy(MarketState.Open, true).canEditDraft).toBe(false);
    expect(priceEditPolicy(MarketState.Pilot, true).note).toContain("Retire o preço");
  });

  it("allows edits in closed markets and when there is no active price", () => {
    expect(priceEditPolicy(MarketState.Closed, true).canEditDraft).toBe(true);
    expect(priceEditPolicy(MarketState.Open, false).canActivate).toBe(true);
  });
});

describe("parseEconomicsPayload", () => {
  it("maps the SQL payload", () => {
    expect(parseEconomicsPayload(payload)).toEqual(base);
  });

  it("returns null for an unknown status or malformed payload", () => {
    expect(parseEconomicsPayload({ ...payload, status: "weird" })).toBeNull();
    expect(parseEconomicsPayload(null)).toBeNull();
    expect(parseEconomicsPayload({ status: "ok" })).toBeNull();
  });
});

describe("priceDialogText", () => {
  const input = {
    priceCents: 2000,
    currency: "EUR",
    marketName: "Portugal",
    marketState: MarketState.Open,
  };

  it("uses a dedicated text to discard a draft", () => {
    const text = priceDialogText("discard", input);
    expect(text.title).toBe("Descartar rascunho?");
    expect(text.body).toBe("O valor salvo é apagado; nada muda para quem compra.");
  });

  it("states the sales effect when retiring in a selling market", () => {
    const text = priceDialogText("retire", input);
    expect(text.title).toBe("Retirar preço?");
    expect(text.body).toContain("deixará de vender até um novo preço ser ativado");
    expect(priceDialogText("retire", { ...input, marketState: MarketState.Closed }).body).toContain(
      "nada muda para quem compra",
    );
  });

  it("describes activation without opening the market", () => {
    expect(priceDialogText("activate", input).body).toContain("Nenhuma venda é aberta");
  });
});
