import { describe, expect, it } from "vitest";
import {
  GELATO_STORE_VIEW_REFETCH_DEADLINE_MS,
  GELATO_STORE_VIEW_REFETCH_MS,
  ReasonMode,
  StoreConfirmKind,
  StoreRowAction,
  buildMappingPayload,
  canConfirmCreate,
  imageIssueText,
  isActiveStoreRow,
  isNameConfirmed,
  isOpenOrdersMessage,
  manualStepsFor,
  reasonModeFor,
  storeActionAvailability,
  storeStateLabel,
  storeViewRefetchInterval,
  suggestMapping,
} from "@/lib/erp/catalog/gelato-store-view";
import { ImageIssueCode, ImageIssueSeverity } from "@/lib/erp/pod/store-image-candidates";
import { NeedsUpdateReason } from "@/lib/erp/pod/store-needs-update";
import { StoreOperation } from "@/lib/erp/pod/store-permissions";
import { PodReadinessGap } from "@/lib/erp/pod/readiness";
import { PodStoreState } from "@/lib/erp/pod/store/types";

const everything = () => true;
const nothing = () => false;
const base = {
  state: PodStoreState.Draft as string,
  linksSynced: true,
  hasRemoteId: true,
  busy: false,
  needsUpdateReasons: [] as string[],
};

describe("storeActionAvailability", () => {
  it("offers nothing without permission", () => {
    const result = storeActionAvailability({ ...base, allowed: nothing });
    expect(Object.values(result).every((value) => !value)).toBe(true);
  });

  it("offers draft actions with every permission", () => {
    const result = storeActionAvailability({ ...base, allowed: everything });
    expect(result[StoreRowAction.Publish]).toBe(true);
    expect(result[StoreRowAction.Update]).toBe(true);
    expect(result[StoreRowAction.Disconnect]).toBe(true);
    expect(result[StoreRowAction.Delete]).toBe(true);
    expect(result[StoreRowAction.Reconcile]).toBe(false);
    expect(result[StoreRowAction.LinkVariants]).toBe(false);
  });

  it("requires the publish permission specifically", () => {
    const result = storeActionAvailability({
      ...base,
      allowed: (operation) => operation !== StoreOperation.Publish,
    });
    expect(result[StoreRowAction.Publish]).toBe(false);
    expect(result[StoreRowAction.Update]).toBe(true);
  });

  it("blocks publish until links are synced and offers linking instead", () => {
    const result = storeActionAvailability({ ...base, linksSynced: false, allowed: everything });
    expect(result[StoreRowAction.Publish]).toBe(false);
    expect(result[StoreRowAction.LinkVariants]).toBe(true);
  });

  it("disables writes while an operation is in flight", () => {
    const result = storeActionAvailability({ ...base, busy: true, allowed: everything });
    expect(result[StoreRowAction.Publish]).toBe(false);
    expect(result[StoreRowAction.Delete]).toBe(false);
    expect(result[StoreRowAction.Refresh]).toBe(true);
  });

  it("offers reconcile only for unresolved creations", () => {
    const unknown = storeActionAvailability({
      ...base,
      state: PodStoreState.CreateUnknown,
      hasRemoteId: false,
      allowed: everything,
    });
    expect(unknown[StoreRowAction.Reconcile]).toBe(true);
    expect(unknown[StoreRowAction.Delete]).toBe(false);
  });

  it("allows deleting a disconnected product but not publishing it", () => {
    const result = storeActionAvailability({
      ...base,
      state: PodStoreState.Disconnected,
      allowed: everything,
    });
    expect(result[StoreRowAction.Delete]).toBe(true);
    expect(result[StoreRowAction.Publish]).toBe(false);
    expect(result[StoreRowAction.Disconnect]).toBe(false);
  });

  it("offers the image acknowledgement only when the image reason is set", () => {
    const without = storeActionAvailability({ ...base, allowed: everything });
    const withImage = storeActionAvailability({
      ...base,
      needsUpdateReasons: [NeedsUpdateReason.Image],
      allowed: everything,
    });
    expect(without[StoreRowAction.AckImage]).toBe(false);
    expect(withImage[StoreRowAction.AckImage]).toBe(true);
  });
});

describe("storeViewRefetchInterval", () => {
  const now = Date.now();
  const idle = { state: PodStoreState.Active, op: null, opLeaseExpiresAt: null };
  const publishing = { state: PodStoreState.Publishing, op: null, opLeaseExpiresAt: null };

  it("does not poll when nothing is pending", () => {
    expect(storeViewRefetchInterval([idle], 0, now)).toBe(false);
    expect(storeViewRefetchInterval([], 0, now)).toBe(false);
  });

  it("polls while publishing and stops after the deadline", () => {
    expect(storeViewRefetchInterval([publishing], 0, now)).toBe(GELATO_STORE_VIEW_REFETCH_MS);
    expect(storeViewRefetchInterval([publishing], GELATO_STORE_VIEW_REFETCH_DEADLINE_MS, now)).toBe(
      false,
    );
  });

  it("polls while an operation lease is live", () => {
    const leased = {
      ...idle,
      op: "update",
      opLeaseExpiresAt: new Date(now + 60000).toISOString(),
    };
    const expired = { ...leased, opLeaseExpiresAt: new Date(now - 1000).toISOString() };
    expect(storeViewRefetchInterval([leased], 0, now)).toBe(GELATO_STORE_VIEW_REFETCH_MS);
    expect(storeViewRefetchInterval([expired], 0, now)).toBe(false);
  });
});

describe("state helpers", () => {
  it("labels known and unknown states", () => {
    expect(storeStateLabel(PodStoreState.Draft)).toBe("Rascunho");
    expect(storeStateLabel("weird")).toBe("weird");
  });

  it("treats deleted and failed creations as inactive", () => {
    expect(isActiveStoreRow(PodStoreState.Deleted)).toBe(false);
    expect(isActiveStoreRow(PodStoreState.CreateFailed)).toBe(false);
    expect(isActiveStoreRow(PodStoreState.CreateUnknown)).toBe(true);
  });
});

describe("reasons and confirmations", () => {
  it("requires a reason to delete an active product", () => {
    expect(reasonModeFor(StoreConfirmKind.Delete, PodStoreState.Active)).toBe(ReasonMode.Required);
    expect(reasonModeFor(StoreConfirmKind.Delete, PodStoreState.Draft)).toBe(ReasonMode.Optional);
    expect(reasonModeFor(StoreConfirmKind.Disconnect, PodStoreState.Active)).toBe(
      ReasonMode.Optional,
    );
    expect(reasonModeFor(StoreConfirmKind.Publish, PodStoreState.Draft)).toBe(ReasonMode.None);
  });

  it("recognises the open orders failure", () => {
    expect(isOpenOrdersMessage("Há pedidos em produção para estas variações.")).toBe(true);
    expect(isOpenOrdersMessage("Outro erro")).toBe(false);
  });

  it("confirms the typed name", () => {
    expect(isNameConfirmed(" Print A ", "Print A")).toBe(true);
    expect(isNameConfirmed("", "")).toBe(false);
    expect(isNameConfirmed("Print", "Print A")).toBe(false);
  });
});

describe("create helpers", () => {
  const erpVariants = [
    { id: "a", external: true },
    { id: "b", external: false },
  ];

  it("suggests a mapping only for one template variant and one external variant", () => {
    expect(suggestMapping(erpVariants, ["t1"])).toEqual({ a: "t1" });
    expect(suggestMapping(erpVariants, ["t1", "t2"])).toEqual({});
    expect(suggestMapping([...erpVariants, { id: "c", external: true }], ["t1"])).toEqual({});
  });

  it("builds the payload in variant order and skips unmapped variants", () => {
    expect(buildMappingPayload(erpVariants, { a: "t1" })).toEqual([
      { variantId: "a", templateVariantId: "t1" },
    ]);
    expect(buildMappingPayload(erpVariants, {})).toEqual([]);
  });

  it("enables confirmation only with a passing precheck", () => {
    const ready = {
      mappingCount: 1,
      imageVersionId: "img",
      precheckLoading: false,
      precheckOk: true,
      busy: false,
    };
    expect(canConfirmCreate(ready)).toBe(true);
    expect(canConfirmCreate({ ...ready, precheckOk: false })).toBe(false);
    expect(canConfirmCreate({ ...ready, precheckOk: null })).toBe(false);
    expect(canConfirmCreate({ ...ready, imageVersionId: "" })).toBe(false);
    expect(canConfirmCreate({ ...ready, precheckLoading: true })).toBe(false);
    expect(canConfirmCreate({ ...ready, busy: true })).toBe(false);
  });
});

describe("text helpers", () => {
  it("explains width failures with required and actual px", () => {
    const text = imageIssueText(
      {
        code: ImageIssueCode.WidthBelow,
        severity: ImageIssueSeverity.Blocker,
        requiredPx: 2575,
        actualPx: 1800,
      },
      300,
    );
    expect(text).toBe("Largura 1800 px; mínimo 2575 px a 300 DPI.");
  });

  it("lists manual steps from readiness gaps", () => {
    expect(
      manualStepsFor([
        PodReadinessGap.LinkNotVerified,
        PodReadinessGap.DestinationNotVerified,
        PodReadinessGap.QuoteMissing,
      ]),
    ).toHaveLength(3);
    expect(manualStepsFor([PodReadinessGap.MarketNotOpen])).toEqual([]);
  });
});
