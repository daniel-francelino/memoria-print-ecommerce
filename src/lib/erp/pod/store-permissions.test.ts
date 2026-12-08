import { describe, expect, it } from "vitest";
import { Action } from "@/lib/shared/auth/actions";
import { STORE_PERMISSIONS, StoreOperation } from "@/lib/erp/pod/store-permissions";

describe("STORE_PERMISSIONS", () => {
  it("covers every operation", () => {
    expect(Object.keys(STORE_PERMISSIONS).sort()).toEqual(Object.values(StoreOperation).sort());
  });

  it("requires manage and link to create, link, disconnect and delete", () => {
    for (const operation of [
      StoreOperation.Create,
      StoreOperation.LinkVariants,
      StoreOperation.Disconnect,
      StoreOperation.Delete,
    ]) {
      expect(STORE_PERMISSIONS[operation]).toEqual([Action.Pod.StoreManage, Action.Pod.Link]);
    }
  });

  it("requires only the publish action to publish", () => {
    expect(STORE_PERMISSIONS[StoreOperation.Publish]).toEqual([Action.Pod.StorePublish]);
  });

  it("needs manage (not publish) for update, refresh, reconcile, ack and template reads", () => {
    for (const operation of [
      StoreOperation.Update,
      StoreOperation.Refresh,
      StoreOperation.Reconcile,
      StoreOperation.AckImage,
      StoreOperation.InspectTemplate,
      StoreOperation.ListImageCandidates,
      StoreOperation.Precheck,
    ]) {
      expect(STORE_PERMISSIONS[operation]).toEqual([Action.Pod.StoreManage]);
    }
  });

  it("lets view-only callers read the list and the status", () => {
    expect(STORE_PERMISSIONS[StoreOperation.ListTemplates]).toEqual([Action.Pod.View]);
    expect(STORE_PERMISSIONS[StoreOperation.View]).toEqual([Action.Pod.View]);
  });
});
