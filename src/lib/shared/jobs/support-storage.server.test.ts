import { afterEach, describe, expect, it, vi } from "vitest";
import { supportStorage } from "@/lib/shared/jobs/support-storage.server";
import * as loggerModule from "@/lib/shared/logger";

const R2_ENV = {
  STORAGE_PROVIDER: "r2",
  R2_ENDPOINT: "https://r2.example.test",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "private-bucket",
};

const stub = (env: Record<string, string>) => {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("supportStorage", () => {
  it("fails closed when R2 is selected but incomplete", () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    stub({ STORAGE_PROVIDER: "r2", R2_BUCKET: "private-bucket" });
    vi.stubEnv("R2_ENDPOINT", "");
    vi.stubEnv("R2_ACCOUNT_ID", "");
    expect(supportStorage()).toBeNull();
    expect(spy).toHaveBeenCalledWith("support-storage", "storage_unavailable");
  });

  it("fails closed when the private bucket equals the public bucket", () => {
    vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    stub({ ...R2_ENV, R2_PUBLIC_BUCKET: "private-bucket" });
    expect(supportStorage()).toBeNull();
  });

  it("returns R2 storage when configured with a distinct public bucket", () => {
    stub({ ...R2_ENV, R2_PUBLIC_BUCKET: "public-bucket" });
    const target = supportStorage();
    expect(target).not.toBeNull();
    expect(target?.storage.list).toBeTypeOf("function");
  });

  it("uses the service-role client in Supabase mode", () => {
    vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    vi.stubEnv("STORAGE_PROVIDER", "supabase");
    stub({
      SUPABASE_URL: "https://project.supabase.test",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
    });
    expect(supportStorage()).not.toBeNull();
  });
});
