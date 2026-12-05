import { describe, expect, it } from "vitest";
import { isMaintenanceOn, renderMaintenancePage, servesMaintenance } from "./maintenance";

describe("maintenance mode", () => {
  it("is off unless the variable is explicitly on", () => {
    for (const value of [undefined, "", "false", "0", "off", "no"]) {
      expect(isMaintenanceOn(value)).toBe(false);
    }
    for (const value of ["true", "TRUE", " 1 ", "on", "yes"]) {
      expect(isMaintenanceOn(value)).toBe(true);
    }
  });

  it("covers the public site only when on", () => {
    expect(servesMaintenance("true", "/", "router")).toBe(true);
    expect(servesMaintenance("true", "/shop/cart", "router")).toBe(true);
    expect(servesMaintenance("false", "/", "router")).toBe(false);
    expect(servesMaintenance(undefined, "/", "router")).toBe(false);
  });

  it("never blocks the backoffice, webhooks, jobs or server functions", () => {
    expect(servesMaintenance("true", "/admin", "router")).toBe(false);
    expect(servesMaintenance("true", "/admin/site", "router")).toBe(false);
    expect(servesMaintenance("true", "/api/webhooks/stripe", "router")).toBe(false);
    expect(servesMaintenance("true", "/api/jobs/tick", "router")).toBe(false);
    expect(servesMaintenance("true", "/_serverFn/abc", "serverFn")).toBe(false);
    expect(servesMaintenance("true", "/administrator", "router")).toBe(true);
  });

  it("renders in the visitor language, Portuguese by default, and is not indexable", () => {
    expect(renderMaintenancePage(undefined)).toContain('<html lang="pt">');
    expect(renderMaintenancePage("en-GB,en;q=0.9")).toContain('<html lang="en">');
    expect(renderMaintenancePage("es-ES")).toContain('<html lang="es">');
    expect(renderMaintenancePage("de-DE")).toContain('<html lang="pt">');
    expect(renderMaintenancePage(undefined)).toContain('content="noindex, nofollow"');
  });
});
