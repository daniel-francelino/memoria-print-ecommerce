import { describe, expect, it } from "vitest";
import { podExceptionOpenInput, podExceptionTextInput } from "@/lib/erp/pod/exceptions-schemas";
import {
  POD_EXCEPTION_TEXT_MAX,
  PodExceptionKind,
  PodExceptionLogType,
  PodExceptionState,
  podExceptionAgeLabel,
  podExceptionKindLabelOf,
  podExceptionKindLabels,
  podExceptionRecordSchema,
  podExceptionRowSchema,
  podExceptionViewOf,
} from "@/lib/erp/pod/exceptions-types";

const ID = "2f0c8c1e-6a0e-4b7a-9d57-0c5d6d2b1a11";
const ORDER = "7b1f6d52-3c0a-4a9e-8f33-5f2f8a9d4c22";

const open = {
  orderNumber: " OS-2027-0001 ",
  kind: PodExceptionKind.CustomsHeld,
  reason: "Alfândega pediu fatura",
  trackingUrl: "",
};

describe("open input", () => {
  it("trims and turns an empty link into null", () => {
    const parsed = podExceptionOpenInput.parse(open);
    expect(parsed.orderNumber).toBe("OS-2027-0001");
    expect(parsed.trackingUrl).toBeNull();
  });

  it("accepts an https link and refuses other schemes", () => {
    expect(
      podExceptionOpenInput.safeParse({ ...open, trackingUrl: "https://track.example.com/x" })
        .success,
    ).toBe(true);
    expect(
      podExceptionOpenInput.safeParse({ ...open, trackingUrl: "http://track.example.com/x" })
        .success,
    ).toBe(false);
    expect(
      podExceptionOpenInput.safeParse({ ...open, trackingUrl: "javascript:alert(1)" }).success,
    ).toBe(false);
  });

  it("refuses unsafe links", () => {
    for (const trackingUrl of [
      "https://user:pw@track.example.com/x",
      "https://track.example.com/a b",
      "https://localhost/x",
      "ftp://track.example.com/x",
      'https://track.example.com/"x"',
    ]) {
      expect(podExceptionOpenInput.safeParse({ ...open, trackingUrl }).success).toBe(false);
    }
  });

  it("refuses the system-only kind, short and long reasons", () => {
    expect(
      podExceptionOpenInput.safeParse({ ...open, kind: PodExceptionKind.ProviderFailed }).success,
    ).toBe(false);
    expect(podExceptionOpenInput.safeParse({ ...open, reason: " ab " }).success).toBe(false);
    expect(
      podExceptionOpenInput.safeParse({ ...open, reason: "x".repeat(POD_EXCEPTION_TEXT_MAX + 1) })
        .success,
    ).toBe(false);
  });
});

describe("text input", () => {
  it("needs a uuid, a positive version and at least 3 characters", () => {
    const base = { exceptionId: ID, version: 2, text: " Reenviado " };
    expect(podExceptionTextInput.parse(base).text).toBe("Reenviado");
    expect(podExceptionTextInput.safeParse({ ...base, text: "ok" }).success).toBe(false);
    expect(podExceptionTextInput.safeParse({ ...base, version: 0 }).success).toBe(false);
    expect(podExceptionTextInput.safeParse({ ...base, exceptionId: "x" }).success).toBe(false);
  });
});

describe("rows and views", () => {
  const row = {
    id: ID,
    order_id: ORDER,
    kind: PodExceptionKind.CustomsHeld,
    state: PodExceptionState.Open,
    carrier: "DHL",
    note: "n",
    action_log: [
      {
        at: "2027-01-01T00:00:00Z",
        by: ID,
        type: PodExceptionLogType.Opened,
        text: "n",
        url: "https://t.example.com",
      },
    ],
    opened_at: "2027-01-01T00:00:00Z",
    resolved_at: null,
    version: 1,
  };

  it("maps the log without exposing the actor", () => {
    const view = podExceptionViewOf(podExceptionRowSchema.parse(row), "OS-2027-0001");
    expect(view.entries).toEqual([
      {
        at: "2027-01-01T00:00:00Z",
        type: PodExceptionLogType.Opened,
        text: "n",
        url: "https://t.example.com",
      },
    ]);
    expect(JSON.stringify(view)).not.toContain(ID + '"by"');
  });

  it("falls back to an empty log when the log is malformed", () => {
    const parsed = podExceptionRowSchema.parse({ ...row, action_log: [{ nope: 1 }] });
    expect(parsed.action_log).toEqual([]);
  });

  it("parses the record and rejects an unknown state", () => {
    const record = { exception_id: ID, version: 2, state: "open", replay: false };
    expect(podExceptionRecordSchema.parse(record).version).toBe(2);
    expect(podExceptionRecordSchema.safeParse({ ...record, state: "x" }).success).toBe(false);
  });
});

describe("labels", () => {
  it("covers every kind and keeps unknown codes readable", () => {
    for (const kind of Object.values(PodExceptionKind)) {
      expect(podExceptionKindLabels[kind]).toBeTruthy();
    }
    expect(podExceptionKindLabelOf("other")).toBe("other");
  });

  it("formats the age in minutes, hours and days", () => {
    const now = Date.parse("2027-01-10T12:00:00Z");
    expect(podExceptionAgeLabel("2027-01-10T11:30:00Z", now)).toBe("há 30 min");
    expect(podExceptionAgeLabel("2027-01-10T07:00:00Z", now)).toBe("há 5 h");
    expect(podExceptionAgeLabel("2027-01-07T12:00:00Z", now)).toBe("há 3 d");
    expect(podExceptionAgeLabel("2027-01-11T12:00:00Z", now)).toBe("há 0 min");
    expect(podExceptionAgeLabel("bad", now)).toBe("");
  });
});
