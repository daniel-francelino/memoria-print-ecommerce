import { describe, expect, it } from "vitest";
import {
  buildPodSpec,
  canCreateLink,
  isRetiredLink,
  quoteBlockHint,
  specOrProductChanged,
  transitionDescription,
  emptySpecForm,
  linkTransitions,
  outcomeLine,
  quoteAgeLabel,
  quoteEnvironmentLabel,
  quoteSourceLabel,
  quoteValidity,
  readinessLines,
  snapshotLines,
  specToForm,
  validateDestination,
  validateProductUid,
} from "@/lib/erp/catalog/external-supply-view";
import { PodReadinessGap } from "@/lib/erp/pod/readiness";
import { PodDestinationStatus, PodLinkStatus } from "@/lib/erp/pod/types";

const now = new Date("2026-11-27T12:00:00Z");

describe("linkTransitions", () => {
  it("offers the transitions the database allows", () => {
    expect(linkTransitions(PodLinkStatus.Draft, true).map((item) => item.status)).toEqual([
      PodLinkStatus.Verified,
      PodLinkStatus.Retired,
    ]);
    expect(linkTransitions(PodLinkStatus.Verified, true).map((item) => item.status)).toEqual([
      PodLinkStatus.Draft,
      PodLinkStatus.Retired,
    ]);
    expect(linkTransitions(PodLinkStatus.Retired, true).map((item) => item.status)).toEqual([
      PodLinkStatus.Draft,
    ]);
  });

  it("hides verification without a verified destination", () => {
    expect(linkTransitions(PodLinkStatus.Draft, false).map((item) => item.status)).toEqual([
      PodLinkStatus.Retired,
    ]);
  });
});

describe("buildPodSpec", () => {
  it("builds the spec with the provider keys", () => {
    const result = buildPodSpec({
      widthPx: "3000",
      heightPx: " 2000 ",
      bleedPx: "",
      orientation: "landscape",
      formats: ["image/png", "image/jpeg", "image/png"],
    });
    expect(result).toEqual({
      ok: true,
      spec: {
        width_px: 3000,
        height_px: 2000,
        bleed_px: 0,
        orientation: "landscape",
        formats: ["image/jpeg", "image/png"],
      },
    });
  });

  it("reports one error per invalid field", () => {
    const result = buildPodSpec({ ...emptySpecForm(), bleedPx: "-1", formats: [] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(
        ["bleedPx", "formats", "heightPx", "widthPx"].sort(),
      );
    }
  });

  it("rejects decimals and zero dimensions", () => {
    expect(buildPodSpec({ ...emptySpecForm(), widthPx: "10.5", heightPx: "0" }).ok).toBe(false);
  });
});

describe("specToForm", () => {
  it("reads a stored spec and falls back to defaults", () => {
    const form = specToForm({
      width_px: 1000,
      height_px: 1500,
      bleed_px: 20,
      orientation: "portrait",
      formats: ["image/png"],
    });
    expect(form).toEqual({
      widthPx: "1000",
      heightPx: "1500",
      bleedPx: "20",
      orientation: "portrait",
      formats: ["image/png"],
    });
    expect(specToForm(null)).toEqual(emptySpecForm());
    expect(specToForm({}).widthPx).toBe("");
  });
});

describe("validateProductUid", () => {
  it("requires a bounded value", () => {
    expect(validateProductUid("  ", 200)).not.toBeNull();
    expect(validateProductUid("a".repeat(201), 200)).not.toBeNull();
    expect(validateProductUid("canvas_30x40", 200)).toBeNull();
  });
});

describe("validateDestination", () => {
  it("requires evidence to verify", () => {
    const errors = validateDestination({
      status: PodDestinationStatus.Verified,
      fulfillmentCountry: "",
      evidence: " ",
    });
    expect(errors["evidence"]).toBeDefined();
    expect(
      validateDestination({
        status: PodDestinationStatus.Unverified,
        fulfillmentCountry: "",
        evidence: "",
      }),
    ).toEqual({});
  });

  it("validates the fulfillment country code", () => {
    const errors = validateDestination({
      status: PodDestinationStatus.Unavailable,
      fulfillmentCountry: "portugal",
      evidence: "",
    });
    expect(errors["fulfillmentCountry"]).toBeDefined();
  });
});

describe("quoteAgeLabel and quoteValidity", () => {
  it("formats the age", () => {
    expect(quoteAgeLabel("2026-11-27T11:59:50Z", now)).toBe("agora");
    expect(quoteAgeLabel("2026-11-27T11:30:00Z", now)).toBe("há 30 min");
    expect(quoteAgeLabel("2026-11-27T09:00:00Z", now)).toBe("há 3 h");
    expect(quoteAgeLabel("2026-11-26T12:00:00Z", now)).toBe("há 1 dia");
    expect(quoteAgeLabel("2026-11-20T12:00:00Z", now)).toBe("há 7 dias");
    expect(quoteAgeLabel("invalid", now)).toBe("—");
  });

  it("classifies the validity", () => {
    expect(quoteValidity(null, now)).toBe("open");
    expect(quoteValidity("2026-11-28T00:00:00Z", now)).toBe("valid");
    expect(quoteValidity("2026-11-27T11:00:00Z", now)).toBe("expired");
  });
});

describe("labels", () => {
  it("labels environment and source", () => {
    expect(quoteEnvironmentLabel("sandbox")).toContain("sandbox");
    expect(quoteEnvironmentLabel("production")).toBe("Produção");
    expect(quoteSourceLabel("provider")).toBe("Fornecedor");
    expect(quoteSourceLabel("manual")).toBe("Manual");
    expect(quoteSourceLabel("other")).toBe("other");
  });
});

describe("outcomeLine", () => {
  const base = {
    country: "PT",
    ok: true,
    recorded: 1,
    pending: 0,
    retryable: false,
    notAttempted: false,
    message: null,
  };

  it("summarizes recorded and pending quotes", () => {
    expect(outcomeLine(base)).toMatchObject({ tone: "success", text: "1 cotação registrada." });
    expect(outcomeLine({ ...base, recorded: 2, pending: 1 })).toMatchObject({
      tone: "warning",
      text: "2 cotações registradas; 1 por apurar.",
    });
  });

  it("explains countries that were not attempted", () => {
    const line = outcomeLine({ ...base, ok: false, notAttempted: true });
    expect(line.tone).toBe("neutral");
    expect(line.text).toContain("Não tentado");
  });

  it("marks retryable failures and keeps the message", () => {
    const line = outcomeLine({
      ...base,
      ok: false,
      retryable: true,
      message: "O fornecedor limitou os pedidos.",
    });
    expect(line.tone).toBe("warning");
    expect(line.text).toContain("limitou");
    expect(line.text).toContain("Tente de novo");
    expect(outcomeLine({ ...base, ok: false, message: "Recusado." }).tone).toBe("negative");
  });
});

describe("readinessLines", () => {
  it("returns one pt-BR line per gap key", () => {
    const lines = readinessLines([PodReadinessGap.QuoteMissing, PodReadinessGap.MarketNotOpen]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("cotação");
  });
});

describe("retired link", () => {
  it("only allows creating a link when none exists", () => {
    expect(canCreateLink(null)).toBe(true);
    expect(canCreateLink({ status: PodLinkStatus.Retired })).toBe(false);
    expect(isRetiredLink({ status: PodLinkStatus.Retired })).toBe(true);
    expect(isRetiredLink({ status: PodLinkStatus.Draft })).toBe(false);
  });

  it("explains that reactivating resets destinations", () => {
    const text = transitionDescription(PodLinkStatus.Draft, PodLinkStatus.Retired);
    expect(text).toContain("Não verificado");
  });
});

describe("specOrProductChanged", () => {
  const link = {
    productUid: "canvas",
    spec: {
      width_px: 100,
      height_px: 200,
      bleed_px: 0,
      orientation: "any",
      formats: ["image/jpeg"],
    },
  };
  const form = {
    widthPx: "100",
    heightPx: "200",
    bleedPx: "0",
    orientation: "any" as const,
    formats: ["image/jpeg" as const],
  };

  it("detects no change and changes", () => {
    expect(specOrProductChanged(link, "canvas", form)).toBe(false);
    expect(specOrProductChanged(link, "canvas2", form)).toBe(true);
    expect(specOrProductChanged(link, "canvas", { ...form, widthPx: "101" })).toBe(true);
  });

  it("ignores the provider snapshot stored in the spec", () => {
    const withSnapshot = {
      ...link,
      spec: { ...link.spec, provider_snapshot: { width_mm: 300, attributes: { A: "b" } } },
    };
    expect(specOrProductChanged(withSnapshot, "canvas", form)).toBe(false);
  });
});

describe("quoteBlockHint", () => {
  it("explains sandbox, manual and expired quotes", () => {
    expect(quoteBlockHint("sandbox", "provider", "valid")).toContain("sandbox");
    expect(quoteBlockHint("production", "manual", "valid")).toContain("manual");
    expect(quoteBlockHint("production", "provider", "expired")).toContain("Atualizar cotação");
    expect(quoteBlockHint("production", "provider", "valid")).toBeNull();
  });
});

describe("snapshotLines", () => {
  it("summarizes the provider snapshot and skips unknown values", () => {
    expect(
      snapshotLines({
        attributes: { Orientation: "ver" },
        widthMm: 300,
        heightMm: 400,
        orientation: "ver",
        isStockable: false,
        supportedCount: 2,
        notSupportedCount: null,
      }),
    ).toEqual([
      "Dimensões: 300 × 400 mm",
      "Orientação: ver",
      "Estoque limitado: não",
      "Países suportados: 2",
      "Atributos: Orientation=ver",
    ]);
  });
});
