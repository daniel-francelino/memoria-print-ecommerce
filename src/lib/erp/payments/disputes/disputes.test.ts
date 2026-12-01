import { describe, expect, it } from "vitest";
import { podExceptionCostInput } from "@/lib/erp/pod/exceptions-schemas";
import { PodExceptionCostBearer, PodExceptionCostKind } from "@/lib/erp/pod/exceptions-types";
import { disputeDecideInput } from "./schemas";
import {
  DisputeDueState,
  DisputeEvidenceAction,
  DisputePackStatus,
  DisputeState,
  disputeNoteRequired,
  disputeOverviewRowOf,
  disputeOverviewSchema,
} from "./types";

const ID = "11111111-1111-4111-8111-111111111111";

const row = {
  dispute_id: ID,
  external_id: "dp_1",
  order_id: ID,
  order_number: "OS-2027-0001",
  state: DisputeState.NeedsResponse,
  amount_cents: 2000,
  currency: "EUR",
  opened_at: "2027-01-01T00:00:00Z",
  evidence_due_at: "2027-01-10T00:00:00Z",
  due_state: DisputeDueState.DueSoon,
  pack_id: ID,
  pack_revision: 2,
  pack_status: DisputePackStatus.Approved,
};

describe("dispute overview", () => {
  it("maps the database row to the view with explicit currency and cents", () => {
    const rows = disputeOverviewSchema.parse([row]);
    const parsed = rows[0];
    expect(disputeOverviewRowOf(parsed as (typeof rows)[number])).toMatchObject({
      amountCents: 2000,
      currency: "EUR",
      dueState: DisputeDueState.DueSoon,
      packStatus: DisputePackStatus.Approved,
      reason: null,
    });
  });

  it("rejects an unknown state", () => {
    expect(disputeOverviewSchema.safeParse([{ ...row, state: "paid" }]).success).toBe(false);
  });
});

describe("dispute decision input", () => {
  it("requires a note for reject and submit only", () => {
    expect(disputeNoteRequired(DisputeEvidenceAction.Rejected)).toBe(true);
    expect(disputeNoteRequired(DisputeEvidenceAction.Submitted)).toBe(true);
    expect(disputeNoteRequired(DisputeEvidenceAction.Approved)).toBe(false);
    expect(disputeNoteRequired(DisputeEvidenceAction.Exported)).toBe(false);
  });

  it("validates action and note length", () => {
    expect(
      disputeDecideInput.safeParse({ packId: ID, action: "approved", note: null }).success,
    ).toBe(true);
    expect(disputeDecideInput.safeParse({ packId: ID, action: "won", note: null }).success).toBe(
      false,
    );
    expect(
      disputeDecideInput.safeParse({ packId: ID, action: "rejected", note: "ab" }).success,
    ).toBe(false);
  });
});

describe("exception cost input", () => {
  const base = {
    exceptionId: ID,
    version: 3,
    requestKey: "key-12345678",
    costKind: PodExceptionCostKind.CustomsDuty,
    bearer: PodExceptionCostBearer.Customer,
    amountCents: 1250,
    currency: " eur ",
    note: "Taxa de importação",
  };

  it("normalizes the currency and keeps integer cents", () => {
    expect(podExceptionCostInput.parse(base).currency).toBe("EUR");
  });

  it("rejects fractional or negative cents and unknown bearer", () => {
    expect(podExceptionCostInput.safeParse({ ...base, amountCents: 12.5 }).success).toBe(false);
    expect(podExceptionCostInput.safeParse({ ...base, amountCents: -1 }).success).toBe(false);
    expect(podExceptionCostInput.safeParse({ ...base, bearer: "supplier" }).success).toBe(false);
  });
});
