import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  NewsletterSettingsMessage,
  applySignUpNewsletterChoice,
  newsletterSettingsMessageOf,
} from "./account-newsletter-choice";
import {
  clearAccountFlowStorage,
  clearNewsletterChoice,
  readNewsletterChoice,
  writeNewsletterChoice,
} from "./account-flow-storage";

const store = vi.hoisted(() => new Map<string, string>());

vi.mock("@/lib/shared/stored", () => ({
  readStoredText: (key: string) => store.get(key) ?? null,
  writeStoredText: (key: string, value: string) => void store.set(key, value),
  writeStored: (key: string, value: unknown) => {
    if (value === null) store.delete(key);
    else store.set(key, JSON.stringify(value));
  },
}));

describe("newsletter choice in flow storage", () => {
  beforeEach(() => store.clear());

  it("is off by default", () => {
    expect(readNewsletterChoice("a@b.pt")).toBe(false);
  });

  it("remembers the choice only for the same e-mail, ignoring case and spaces", () => {
    writeNewsletterChoice(" A@B.pt ", true);
    expect(readNewsletterChoice("a@b.pt")).toBe(true);
    expect(readNewsletterChoice("other@b.pt")).toBe(false);
  });

  it("writing off removes a previous choice", () => {
    writeNewsletterChoice("a@b.pt", true);
    writeNewsletterChoice("a@b.pt", false);
    expect(readNewsletterChoice("a@b.pt")).toBe(false);
  });

  it("is cleared with the flow storage", () => {
    writeNewsletterChoice("a@b.pt", true);
    clearAccountFlowStorage();
    expect(readNewsletterChoice("a@b.pt")).toBe(false);
    writeNewsletterChoice("a@b.pt", true);
    clearNewsletterChoice();
    expect(readNewsletterChoice("a@b.pt")).toBe(false);
  });
});

describe("applySignUpNewsletterChoice", () => {
  it("does nothing when the box was not ticked", async () => {
    const setNewsletter = vi.fn();
    const clearChoice = vi.fn();
    const done = await applySignUpNewsletterChoice({
      readChoice: () => false,
      clearChoice,
      setNewsletter,
    });
    expect(done).toBe(false);
    expect(setNewsletter).not.toHaveBeenCalled();
    expect(clearChoice).toHaveBeenCalledTimes(1);
  });

  it("calls the setter once with on=true and clears the choice", async () => {
    const setNewsletter = vi.fn().mockResolvedValue({ status: "ok" });
    const clearChoice = vi.fn();
    const done = await applySignUpNewsletterChoice({
      readChoice: () => true,
      clearChoice,
      setNewsletter,
    });
    expect(done).toBe(true);
    expect(setNewsletter).toHaveBeenCalledTimes(1);
    expect(setNewsletter).toHaveBeenCalledWith(true);
    expect(clearChoice).toHaveBeenCalledTimes(1);
  });

  it("is one-shot across repeated runs with real storage", async () => {
    store.clear();
    writeNewsletterChoice("a@b.pt", true);
    const setNewsletter = vi.fn().mockResolvedValue({ status: "ok" });
    const deps = {
      readChoice: () => readNewsletterChoice("a@b.pt"),
      clearChoice: clearNewsletterChoice,
      setNewsletter,
    };
    await applySignUpNewsletterChoice(deps);
    await applySignUpNewsletterChoice(deps);
    expect(setNewsletter).toHaveBeenCalledTimes(1);
  });

  it.each(["signed_out", "rate_limited", "invalid"])(
    "does not throw on status %s",
    async (status) => {
      const done = await applySignUpNewsletterChoice({
        readChoice: () => true,
        clearChoice: vi.fn(),
        setNewsletter: vi.fn().mockResolvedValue({ status }),
      });
      expect(done).toBe(false);
    },
  );

  it("swallows a rejected call and still clears the choice", async () => {
    const clearChoice = vi.fn();
    const done = await applySignUpNewsletterChoice({
      readChoice: () => true,
      clearChoice,
      setNewsletter: vi.fn().mockRejectedValue(new Error("network")),
    });
    expect(done).toBe(false);
    expect(clearChoice).toHaveBeenCalledTimes(1);
  });
});

describe("newsletterSettingsMessageOf", () => {
  it("maps statuses to message keys", () => {
    expect(newsletterSettingsMessageOf("ok")).toBe(NewsletterSettingsMessage.Saved);
    expect(newsletterSettingsMessageOf("rate_limited")).toBe(NewsletterSettingsMessage.RateLimited);
    expect(newsletterSettingsMessageOf("signed_out")).toBe(NewsletterSettingsMessage.Failed);
    expect(newsletterSettingsMessageOf("invalid")).toBe(NewsletterSettingsMessage.Failed);
  });
});
