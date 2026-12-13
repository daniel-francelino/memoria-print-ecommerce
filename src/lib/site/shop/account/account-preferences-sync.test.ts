import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  persistPreferredCurrency,
  persistPreferredLanguage,
  resetPreferenceSync,
} from "@/lib/site/shop/account/account-preferences-sync";

const mocks = vi.hoisted(() => ({
  updateAccountPreferences: vi.fn(),
  updateAccountCurrency: vi.fn(),
}));

vi.mock("@/lib/site/shop/account/account-orders.functions", () => mocks);

const signedIn = (locale: string | null, version = 1) => ({
  signedIn: true as const,
  email: "a@b.pt",
  locale,
  version,
  name: null,
  phone: null,
  phoneCountry: null,
  credentials: [],
  stepUpActive: false,
});

const clientWith = (view: unknown) => {
  const client = new QueryClient();
  if (view) client.setQueryData([QueryKey.AccountSession], view);
  return client;
};

beforeEach(() => {
  resetPreferenceSync();
  mocks.updateAccountPreferences.mockReset();
  mocks.updateAccountCurrency.mockReset();
  mocks.updateAccountPreferences.mockResolvedValue({ ok: true, version: 2 });
  mocks.updateAccountCurrency.mockResolvedValue({ ok: true });
});

describe("persistPreferredLanguage", () => {
  it("does nothing without a signed-in session", async () => {
    await persistPreferredLanguage(clientWith(null), "en");
    await persistPreferredLanguage(clientWith({ signedIn: false }), "en");
    expect(mocks.updateAccountPreferences).not.toHaveBeenCalled();
  });

  it("saves a changed language and refreshes the cached version", async () => {
    const client = clientWith(signedIn("pt-PT", 1));
    await persistPreferredLanguage(client, "en");
    expect(mocks.updateAccountPreferences).toHaveBeenCalledWith({
      data: { locale: "en", version: 1 },
    });
    expect(client.getQueryData([QueryKey.AccountSession])).toMatchObject({
      locale: "en",
      version: 2,
    });
  });

  it("skips an unchanged language and unsupported codes", async () => {
    await persistPreferredLanguage(clientWith(signedIn("pt-PT")), "pt");
    await persistPreferredLanguage(clientWith(signedIn("en")), "fr");
    expect(mocks.updateAccountPreferences).not.toHaveBeenCalled();
  });

  it("chains consecutive changes on the fresh version", async () => {
    const client = clientWith(signedIn("pt", 1));
    void persistPreferredLanguage(client, "en");
    await persistPreferredLanguage(client, "es");
    expect(mocks.updateAccountPreferences).toHaveBeenNthCalledWith(2, {
      data: { locale: "es", version: 2 },
    });
  });

  it("swallows failures and refetches on a conflict", async () => {
    const client = clientWith(signedIn("pt"));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    mocks.updateAccountPreferences.mockResolvedValueOnce({
      ok: false,
      conflict: true,
      message: "x",
    });
    await expect(persistPreferredLanguage(client, "en")).resolves.toBeUndefined();
    expect(invalidate).toHaveBeenCalled();
    mocks.updateAccountPreferences.mockRejectedValueOnce(new Error("down"));
    await expect(persistPreferredLanguage(client, "es")).resolves.toBeUndefined();
  });
});

describe("persistPreferredCurrency", () => {
  it("does nothing without a signed-in session or with a malformed code", async () => {
    await persistPreferredCurrency(clientWith(null), "USD");
    await persistPreferredCurrency(clientWith(signedIn("pt")), "usd");
    expect(mocks.updateAccountCurrency).not.toHaveBeenCalled();
  });

  it("saves once per value and again when it changes", async () => {
    const client = clientWith(signedIn("pt"));
    await persistPreferredCurrency(client, "USD");
    await persistPreferredCurrency(client, "USD");
    await persistPreferredCurrency(client, "EUR");
    expect(mocks.updateAccountCurrency).toHaveBeenCalledTimes(2);
    expect(mocks.updateAccountCurrency).toHaveBeenLastCalledWith({ data: { currency: "EUR" } });
  });

  it("retries later after a failed save and never throws", async () => {
    const client = clientWith(signedIn("pt"));
    mocks.updateAccountCurrency.mockRejectedValueOnce(new Error("down"));
    await expect(persistPreferredCurrency(client, "USD")).resolves.toBeUndefined();
    await persistPreferredCurrency(client, "USD");
    expect(mocks.updateAccountCurrency).toHaveBeenCalledTimes(2);
  });
});
