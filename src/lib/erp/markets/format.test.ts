import { describe, expect, it } from "vitest";
import { joinCodes } from "@/lib/erp/markets/format";

describe("joinCodes", () => {
  it("joins codes in Portuguese", () => {
    expect(joinCodes([])).toBe("");
    expect(joinCodes(["E3"])).toBe("E3");
    expect(joinCodes(["E3", "E7"])).toBe("E3 e E7");
    expect(joinCodes(["E1", "E3", "E7"])).toBe("E1, E3 e E7");
  });
});
