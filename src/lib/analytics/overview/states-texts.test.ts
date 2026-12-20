import { describe, expect, it } from "vitest";
import {
  EMPTY_COPY,
  ReportEmptyCause,
  STATE_ERROR_DESCRIPTION,
  STATE_ERROR_TITLE,
  STATE_LOADING_LABEL,
  STATE_RETRY,
  STATE_RETRYING,
} from "./states-texts";

const ALL_STRINGS = [
  ...Object.values(EMPTY_COPY).flatMap((copy) => [copy.title, copy.description]),
  STATE_ERROR_TITLE,
  STATE_ERROR_DESCRIPTION,
  STATE_RETRY,
  STATE_RETRYING,
  STATE_LOADING_LABEL,
];

describe("states-texts", () => {
  it("has copy for every cause", () => {
    for (const cause of Object.values(ReportEmptyCause)) {
      expect(EMPTY_COPY[cause].title.length).toBeGreaterThan(0);
      expect(EMPTY_COPY[cause].description.length).toBeGreaterThan(0);
    }
  });

  it("uses distinct copy per cause", () => {
    const titles = Object.values(EMPTY_COPY).map((copy) => copy.title);
    const descriptions = Object.values(EMPTY_COPY).map((copy) => copy.description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  it("never contains digits or percent signs", () => {
    for (const text of ALL_STRINGS) {
      expect(text).not.toMatch(/[0-9%]/);
    }
  });
});
