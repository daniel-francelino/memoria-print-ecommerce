import { Action, type ActionKey } from "@/lib/shared/auth/actions";

export const StoreOperation = {
  ListTemplates: "list_templates",
  InspectTemplate: "inspect_template",
  ListImageCandidates: "list_image_candidates",
  Precheck: "precheck",
  Create: "create",
  View: "view",
  Refresh: "refresh",
  Reconcile: "reconcile",
  LinkVariants: "link_variants",
  Publish: "publish",
  Update: "update",
  Disconnect: "disconnect",
  Delete: "delete",
  AckImage: "ack_image",
} as const;
export type StoreOperation = (typeof StoreOperation)[keyof typeof StoreOperation];

type RequiredActions = readonly [ActionKey, ...ActionKey[]];

export const STORE_PERMISSIONS: Readonly<Record<StoreOperation, RequiredActions>> = {
  [StoreOperation.ListTemplates]: [Action.Pod.View],
  [StoreOperation.InspectTemplate]: [Action.Pod.StoreManage],
  [StoreOperation.ListImageCandidates]: [Action.Pod.StoreManage],
  [StoreOperation.Precheck]: [Action.Pod.StoreManage],
  [StoreOperation.Create]: [Action.Pod.StoreManage, Action.Pod.Link],
  [StoreOperation.View]: [Action.Pod.View],
  [StoreOperation.Refresh]: [Action.Pod.StoreManage],
  [StoreOperation.Reconcile]: [Action.Pod.StoreManage],
  [StoreOperation.LinkVariants]: [Action.Pod.StoreManage, Action.Pod.Link],
  [StoreOperation.Publish]: [Action.Pod.StorePublish],
  [StoreOperation.Update]: [Action.Pod.StoreManage],
  [StoreOperation.Disconnect]: [Action.Pod.StoreManage, Action.Pod.Link],
  [StoreOperation.Delete]: [Action.Pod.StoreManage, Action.Pod.Link],
  [StoreOperation.AckImage]: [Action.Pod.StoreManage],
};
