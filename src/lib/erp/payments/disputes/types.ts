import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const DisputeState = {
  NeedsResponse: "needs_response",
  UnderReview: "under_review",
  Won: "won",
  Lost: "lost",
  Closed: "closed",
} as const;
export type DisputeState = ValueOf<typeof DisputeState>;

export const DisputeEvidenceAction = {
  Approved: "approved",
  Rejected: "rejected",
  Exported: "exported",
  Submitted: "submitted",
} as const;
export type DisputeEvidenceAction = ValueOf<typeof DisputeEvidenceAction>;

export const DisputeDecisionAction = {
  Approved: DisputeEvidenceAction.Approved,
  Rejected: DisputeEvidenceAction.Rejected,
  Submitted: DisputeEvidenceAction.Submitted,
} as const;
export type DisputeDecisionAction = ValueOf<typeof DisputeDecisionAction>;

export const DisputePackStatus = {
  Draft: "draft",
  Approved: "approved",
  Rejected: "rejected",
  Submitted: "submitted",
} as const;
export type DisputePackStatus = ValueOf<typeof DisputePackStatus>;

export const DisputeDueState = {
  Ok: "ok",
  DueSoon: "due_soon",
  Overdue: "overdue",
} as const;
export type DisputeDueState = ValueOf<typeof DisputeDueState>;

export const DISPUTE_NOTE_MIN = 3;
export const DISPUTE_NOTE_MAX = 300;

export const disputeStateLabels: Record<DisputeState, string> = {
  [DisputeState.NeedsResponse]: "Aguardando resposta",
  [DisputeState.UnderReview]: "Em análise no banco",
  [DisputeState.Won]: "Ganha",
  [DisputeState.Lost]: "Perdida",
  [DisputeState.Closed]: "Encerrada",
};

export const disputePackStatusLabels: Record<DisputePackStatus, string> = {
  [DisputePackStatus.Draft]: "Aguardando revisão",
  [DisputePackStatus.Approved]: "Aprovado",
  [DisputePackStatus.Rejected]: "Recusado",
  [DisputePackStatus.Submitted]: "Enviado ao Stripe",
};

export const disputeDueLabels: Record<DisputeDueState, string> = {
  [DisputeDueState.Ok]: "No prazo",
  [DisputeDueState.DueSoon]: "Prazo perto do fim",
  [DisputeDueState.Overdue]: "Prazo vencido",
};

export const disputeOverviewRowSchema = z.object({
  dispute_id: z.string().uuid(),
  external_id: z.string(),
  order_id: z.string().uuid(),
  order_number: z.string(),
  state: z.nativeEnum(DisputeState),
  reason: z.string().optional(),
  amount_cents: z.number().int().positive(),
  currency: z.string().length(3),
  opened_at: z.string(),
  evidence_due_at: z.string().optional(),
  due_state: z.nativeEnum(DisputeDueState).optional(),
  pack_id: z.string().uuid().optional(),
  pack_revision: z.number().int().positive().optional(),
  pack_hash: z.string().optional(),
  pack_built_at: z.string().optional(),
  pack_status: z.nativeEnum(DisputePackStatus).optional(),
});
export const disputeOverviewSchema = z.array(disputeOverviewRowSchema);

export type DisputeOverviewRow = {
  disputeId: string;
  externalId: string;
  orderId: string;
  orderNumber: string;
  state: DisputeState;
  reason: string | null;
  amountCents: number;
  currency: string;
  dueAt: string | null;
  dueState: DisputeDueState | null;
  packId: string | null;
  packRevision: number | null;
  packStatus: DisputePackStatus | null;
};

export const disputeOverviewRowOf = (
  row: z.infer<typeof disputeOverviewRowSchema>,
): DisputeOverviewRow => ({
  disputeId: row.dispute_id,
  externalId: row.external_id,
  orderId: row.order_id,
  orderNumber: row.order_number,
  state: row.state,
  reason: row.reason ?? null,
  amountCents: row.amount_cents,
  currency: row.currency,
  dueAt: row.evidence_due_at ?? null,
  dueState: row.due_state ?? null,
  packId: row.pack_id ?? null,
  packRevision: row.pack_revision ?? null,
  packStatus: row.pack_status ?? null,
});

export const disputeWriteResultSchema = z.object({
  pack_id: z.string().uuid(),
  replay: z.boolean(),
  revision: z.number().int().positive().optional(),
  snapshot_hash: z.string().optional(),
  action: z.nativeEnum(DisputeEvidenceAction).optional(),
});

export const disputePackSnapshotSchema = z.object({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  snapshot_hash: z.string(),
  snapshot: z.record(z.string(), z.unknown()),
});

export type DisputePackSnapshot = {
  id: string;
  revision: number;
  hash: string;
  json: string;
};

export const disputeNoteRequired = (action: DisputeDecisionAction) =>
  action === DisputeEvidenceAction.Rejected || action === DisputeEvidenceAction.Submitted;
