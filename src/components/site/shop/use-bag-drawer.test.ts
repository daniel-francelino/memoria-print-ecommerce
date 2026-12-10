import { beforeEach, describe, expect, it, vi } from "vitest";

const load = async () => {
  vi.resetModules();
  return import("@/components/site/shop/use-bag-drawer");
};

let drawer: Awaited<ReturnType<typeof load>>;

beforeEach(async () => {
  drawer = await load();
});

describe("bag drawer opening", () => {
  it("is automatic when opened automatically", () => {
    drawer.openBagDrawerAutomatically();
    expect(drawer.readBagDrawerState()).toEqual({ open: true, automatic: true });
  });

  it("a deliberate open while automatically open becomes user-initiated", () => {
    drawer.openBagDrawerAutomatically();
    drawer.setBagDrawerOpen(true);
    expect(drawer.readBagDrawerState()).toEqual({ open: true, automatic: false });
  });

  it("an automatic open does not override an open drawer", () => {
    drawer.setBagDrawerOpen(true);
    drawer.openBagDrawerAutomatically();
    expect(drawer.readBagDrawerState()).toEqual({ open: true, automatic: false });
  });

  it("closing resets and a redundant close changes nothing", () => {
    drawer.openBagDrawerAutomatically();
    drawer.setBagDrawerOpen(false);
    expect(drawer.readBagDrawerState()).toEqual({ open: false, automatic: false });
    drawer.setBagDrawerOpen(false);
    expect(drawer.readBagDrawerState()).toEqual({ open: false, automatic: false });
  });
});
