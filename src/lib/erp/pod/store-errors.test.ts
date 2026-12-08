import { describe, expect, it } from "vitest";
import {
  StoreMessage,
  isRemoteNotFound,
  isUnknownWriteOutcome,
  mapStoreProviderError,
  storeErrorCode,
} from "@/lib/erp/pod/store-errors";
import { dbErrorCode, dbErrorMessage } from "@/lib/shared/auth/errors";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";

describe("mapStoreProviderError", () => {
  it("maps definite errors to specific messages", () => {
    expect(mapStoreProviderError(new PodError(PodErrorCode.Auth, 401), true).message).toBe(
      StoreMessage.Auth,
    );
    expect(
      mapStoreProviderError(new PodError(PodErrorCode.InvalidRequest, 400), true),
    ).toMatchObject({
      code: "invalid",
      message: StoreMessage.InvalidRequest,
    });
    expect(mapStoreProviderError(new PodError(PodErrorCode.NotConfigured), false).message).toBe(
      StoreMessage.NotConfigured,
    );
    expect(mapStoreProviderError(new PodError(PodErrorCode.RateLimited, 429), true).message).toBe(
      StoreMessage.RateLimited,
    );
  });

  it("uses the caller's not-found subject", () => {
    expect(mapStoreProviderError(new PodError(PodErrorCode.NotFound, 404), false).message).toBe(
      StoreMessage.TemplateNotFound,
    );
    expect(
      mapStoreProviderError(
        new PodError(PodErrorCode.NotFound, 404),
        true,
        StoreMessage.ProductNotFound,
      ).message,
    ).toBe(StoreMessage.ProductNotFound);
  });

  it("tells the owner to verify after an ambiguous write and not after a read", () => {
    for (const code of [PodErrorCode.Timeout, PodErrorCode.Network, PodErrorCode.Unavailable]) {
      expect(mapStoreProviderError(new PodError(code), true).message).toBe(
        StoreMessage.UnknownOutcome,
      );
      expect(mapStoreProviderError(new PodError(code), false).message).toBe(
        StoreMessage.ReadFailed,
      );
    }
    expect(mapStoreProviderError(new Error("boom"), true).message).toBe(
      StoreMessage.UnknownOutcome,
    );
  });

  it("never leaks the underlying error text", () => {
    const message = mapStoreProviderError(new Error("secret https://x?sig=abc"), true).message;
    expect(message).not.toContain("secret");
    expect(message).not.toContain("sig=");
  });

  it("maps duplicate store products to a conflict", () => {
    expect(mapStoreProviderError(new PodError(PodErrorCode.MultipleProducts), false).code).toBe(
      "conflict",
    );
  });
});

describe("write outcome classification", () => {
  it("treats timeouts, network, 5xx, 429 and unknown throws as unknown outcomes", () => {
    for (const code of [
      PodErrorCode.Timeout,
      PodErrorCode.Network,
      PodErrorCode.Unavailable,
      PodErrorCode.UnexpectedResponse,
      PodErrorCode.RateLimited,
    ]) {
      expect(isUnknownWriteOutcome(new PodError(code))).toBe(true);
    }
    expect(isUnknownWriteOutcome(new TypeError("x"))).toBe(true);
  });

  it("treats rejections as definite failures", () => {
    for (const code of [PodErrorCode.InvalidRequest, PodErrorCode.Auth, PodErrorCode.NotFound]) {
      expect(isUnknownWriteOutcome(new PodError(code))).toBe(false);
    }
  });

  it("exposes codes without messages and detects 404", () => {
    expect(storeErrorCode(new PodError(PodErrorCode.Timeout))).toBe("timeout");
    expect(storeErrorCode(new Error("x"))).toBe("unexpected_error");
    expect(isRemoteNotFound(new PodError(PodErrorCode.NotFound, 404))).toBe(true);
    expect(isRemoteNotFound(new PodError(PodErrorCode.Auth, 401))).toBe(false);
  });
});

describe("database error mapping for store functions", () => {
  it("maps each store SQL code to a pt-BR message and the right failure code", () => {
    expect(dbErrorMessage("store_open_orders")).toBe(
      "Há pedidos em produção para estas variações.",
    );
    expect(dbErrorCode("store_not_found")).toBe("not_found");
    expect(dbErrorCode("store_in_flight")).toBe("invalid");
    expect(dbErrorCode("forbidden")).toBe("denied");
    expect(dbErrorCode("version_conflict")).toBe("conflict");
    for (const key of [
      "store_state_invalid",
      "store_duplicate",
      "store_uid_mismatch",
      "store_links_pending",
    ]) {
      expect(dbErrorMessage(key, "fallback")).not.toBe("fallback");
    }
  });
});
