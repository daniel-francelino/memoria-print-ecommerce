import { describe, expect, it } from "vitest";
import {
  blockerLabelsOf,
  describeSendResult,
  PodSendMode,
  PodSendNotice,
  podStuckListSchema,
  queueModeOf,
  sendModeOf,
  stuckAgeLabel,
  stuckErrorLabel,
} from "@/lib/erp/pod/send-queue-types";
import { PodBlocker, PodSendOutcomeKind, podBlockerLabels } from "@/lib/erp/pod/send-types";

describe("send mode", () => {
  it("prefers auto, falls back to manual, else none", () => {
    expect(sendModeOf({ readyAuto: true, readyManual: true })).toBe(PodSendMode.Auto);
    expect(sendModeOf({ readyAuto: false, readyManual: true })).toBe(PodSendMode.Manual);
    expect(sendModeOf({ readyAuto: false, readyManual: false })).toBeNull();
  });

  it("offers a resend for failed attempts only", () => {
    const ready = { readyAuto: false, readyManual: false };
    expect(queueModeOf({ ...ready, podState: "failed" })).toBe(PodSendMode.Resend);
    expect(queueModeOf({ ...ready, podState: "submitting" })).toBeNull();
    expect(queueModeOf({ readyAuto: true, readyManual: true, podState: null })).toBe(
      PodSendMode.Auto,
    );
  });
});

describe("blocker labels", () => {
  it("maps known codes and keeps unknown ones", () => {
    expect(blockerLabelsOf([PodBlocker.NoPayment, "future_code"])).toEqual([
      podBlockerLabels[PodBlocker.NoPayment],
      "future_code",
    ]);
  });
});

describe("send result", () => {
  it("maps each provider state to a message", () => {
    expect(describeSendResult({ ok: true, view: { state: PodSendOutcomeKind.Sent } }).tone).toBe(
      PodSendNotice.Success,
    );
    expect(
      describeSendResult({ ok: true, view: { state: PodSendOutcomeKind.InProgress } }).tone,
    ).toBe(PodSendNotice.Warning);
    expect(
      describeSendResult({ ok: true, view: { state: PodSendOutcomeKind.Unconfirmed } }).message,
    ).toMatch(/Não envie de novo/);
  });

  it("surfaces a blocked result message as an error", () => {
    expect(describeSendResult({ ok: false, message: "Bloqueado." })).toEqual({
      tone: PodSendNotice.Error,
      message: "Bloqueado.",
    });
  });
});

describe("stuck helpers", () => {
  it("formats age", () => {
    expect(stuckAgeLabel(45)).toBe("45 min");
    expect(stuckAgeLabel(130)).toBe("2 h");
  });

  it("parses the stuck list and rejects bad ids", () => {
    const row = {
      order_id: "11111111-1111-4111-8111-111111111111",
      actor: "22222222-2222-4222-8222-222222222222",
      manual: false,
      reason: null,
      age_minutes: 70,
      last_error: null,
    };
    expect(podStuckListSchema.parse([row])).toHaveLength(1);
    expect(() => podStuckListSchema.parse([{ ...row, order_id: "x" }])).toThrow();
  });
});

describe("stuck error label", () => {
  it("labels known codes and ignores unsafe text", () => {
    expect(stuckErrorLabel("pod_not_found:2")).toMatch(/não encontrado/);
    expect(stuckErrorLabel("pod_create_called")).toMatch(/sem resposta/);
    expect(stuckErrorLabel("Some <b>body</b>")).toBeNull();
    expect(stuckErrorLabel(null)).toBeNull();
  });
});
