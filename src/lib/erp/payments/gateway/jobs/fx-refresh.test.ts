import { describe, expect, it } from "vitest";
import { createFxRefreshHandler } from "@/lib/erp/payments/gateway/jobs/fx-refresh";
import { createFakeFxProvider } from "@/lib/shared/fx/fake";
import type { JobContext, JobRpc } from "@/lib/shared/jobs/runner";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

const job = (): JobContext => ({
  id: "j1",
  kind: "fx.refresh",
  attempts: 1,
  signal: new AbortController().signal,
});

const makeRpc = (targets: string[], failQuote?: string) => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const rpc: JobRpc = async (name, args) => {
    calls.push({ name, args });
    if (name === ServiceRpc.FxRefreshTargets) return targets;
    if (failQuote && args["p_quote"] === failQuote) throw new Error("db");
    return 1;
  };
  return { rpc, calls };
};

describe("fx refresh handler", () => {
  it("records a rate for each released non-EUR currency", async () => {
    const { rpc, calls } = makeRpc(["EUR", "GBP", "USD"]);
    const provider = createFakeFxProvider({ rates: { USD: 1_100_000, GBP: 850_000 } });
    await createFxRefreshHandler(() => provider)(job(), rpc);
    expect(provider.calls[0]).toEqual({ base: "EUR", quotes: ["GBP", "USD"] });
    const recorded = calls.filter((item) => item.name === ServiceRpc.FxRateRecordService);
    expect(recorded.map((item) => item.args)).toEqual([
      expect.objectContaining({ p_quote: "GBP", p_rate_micro: 850_000, p_source: "fake" }),
      expect.objectContaining({ p_quote: "USD", p_rate_micro: 1_100_000, p_source: "fake" }),
    ]);
  });

  it("does nothing when only EUR is released", async () => {
    const { rpc, calls } = makeRpc(["EUR"]);
    const provider = createFakeFxProvider({ rates: {} });
    await createFxRefreshHandler(() => provider)(job(), rpc);
    expect(provider.calls).toHaveLength(0);
    expect(calls).toHaveLength(1);
  });

  it("records what exists and then fails when a currency has no rate", async () => {
    const { rpc, calls } = makeRpc(["EUR", "BRL", "USD"]);
    const provider = createFakeFxProvider({ rates: { USD: 1_100_000 } });
    await expect(createFxRefreshHandler(() => provider)(job(), rpc)).rejects.toThrow(
      "fx_rate_missing",
    );
    expect(calls.filter((item) => item.name === ServiceRpc.FxRateRecordService)).toHaveLength(1);
  });

  it("keeps recording after one failed write and then fails", async () => {
    const { rpc, calls } = makeRpc(["EUR", "GBP", "USD"], "GBP");
    const provider = createFakeFxProvider({ rates: { USD: 1_100_000, GBP: 850_000 } });
    await expect(createFxRefreshHandler(() => provider)(job(), rpc)).rejects.toThrow(
      "fx_record_failed",
    );
    expect(calls.filter((item) => item.name === ServiceRpc.FxRateRecordService)).toHaveLength(2);
  });

  it("rejects a malformed targets answer", async () => {
    const rpc: JobRpc = async () => ["eur"];
    const provider = createFakeFxProvider({ rates: {} });
    await expect(createFxRefreshHandler(() => provider)(job(), rpc)).rejects.toThrow();
  });
});
