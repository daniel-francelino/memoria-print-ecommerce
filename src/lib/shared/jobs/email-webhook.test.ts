import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EmailEnv } from "@/lib/shared/email/config";
import {
  EmailEventType,
  recipientDomainOf,
  recipientHashOf,
} from "@/lib/shared/jobs/email-suppression";
import {
  EMAIL_WEBHOOK_MAX_BODY_BYTES,
  EMAIL_WEBHOOK_MAX_EVENTS,
  EmailWebhookStatus,
  handleEmailWebhook,
  resolveEmailWebhookVerifier,
  type EmailWebhookVerifier,
  type EmailWebhookVerifierFactory,
  type ParsedEmailEvent,
} from "@/lib/shared/jobs/email-webhook";
import { logError } from "@/lib/shared/logger";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => vi.mocked(logError).mockClear());

const SECRET = "test-recipient-secret";
const ADDRESS = "Ana.Silva@Example.pt";
const EVENT_UUID = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const GOOD_SIGNATURE = "good";

const event = (overrides: Partial<ParsedEmailEvent> = {}): ParsedEmailEvent => ({
  eventId: "evt-1",
  type: EmailEventType.HardBounce,
  recipient: ADDRESS,
  occurredAt: "2027-01-01T10:00:00Z",
  ...overrides,
});

const fakeVerifier = (events: ParsedEmailEvent[] | null = [event()]): EmailWebhookVerifier => ({
  provider: "fake",
  verify: async ({ headers }) => headers.get("x-fake-signature") === GOOD_SIGNATURE,
  parse: () => events,
});

const verifiers = (
  verifier: EmailWebhookVerifier,
): Record<string, EmailWebhookVerifierFactory> => ({
  http: () => verifier,
});

const env = (extra: Record<string, string> = {}): ((name: string) => string | undefined) => {
  const values: Record<string, string> = {
    [EmailEnv.Provider]: "http",
    IP_HASH_SECRET: SECRET,
    ...extra,
  };
  return (name) => values[name];
};

const post = (body = "{}", headers: Record<string, string> = {}) =>
  new Request("https://shop.example/api/email/webhook", {
    method: "POST",
    body,
    headers: { "x-fake-signature": GOOD_SIGNATURE, ...headers },
  });

const rpcOf = (state = "received") =>
  vi.fn(async (name: string, _args?: unknown) =>
    name === ServiceRpc.EmailEventIngest
      ? { event_id: EVENT_UUID, state, duplicate: state !== "received" }
      : { state: "processed" },
  );

describe("email webhook route", () => {
  it("answers 503 and stores nothing without a provider", async () => {
    const rpc = rpcOf();
    for (const provider of [undefined, "none", "log", "http", "weird"]) {
      const readEnv = env(provider ? { [EmailEnv.Provider]: provider } : {});
      const response = await handleEmailWebhook(post(), {
        readEnv: (name) => (name === EmailEnv.Provider && !provider ? undefined : readEnv(name)),
        rpc,
      });
      expect(response.status).toBe(EmailWebhookStatus.Unavailable);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("selects the verifier by EMAIL_PROVIDER from the registry only", () => {
    const verifier = fakeVerifier();
    expect(resolveEmailWebhookVerifier(env(), verifiers(verifier))).toBe(verifier);
    expect(
      resolveEmailWebhookVerifier(env({ [EmailEnv.Provider]: "log" }), verifiers(verifier)),
    ).toBeNull();
    expect(
      resolveEmailWebhookVerifier(env({ [EmailEnv.Provider]: "toString" }), verifiers(verifier)),
    ).toBeNull();
    expect(resolveEmailWebhookVerifier(env())).toBeNull();
  });

  it("answers 503 when the recipient secret is missing in production", async () => {
    const rpc = rpcOf();
    const response = await handleEmailWebhook(post(), {
      readEnv: env({ IP_HASH_SECRET: "" }),
      rpc,
      verifiers: verifiers(fakeVerifier()),
      production: true,
    });
    expect(response.status).toBe(EmailWebhookStatus.Unavailable);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a bad signature before parsing or storing", async () => {
    const rpc = rpcOf();
    const verifier = fakeVerifier();
    const parse = vi.spyOn(verifier, "parse");
    const response = await handleEmailWebhook(post("{}", { "x-fake-signature": "bad" }), {
      readEnv: env(),
      rpc,
      verifiers: verifiers(verifier),
    });
    expect(response.status).toBe(EmailWebhookStatus.Unauthorized);
    expect(parse).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("treats a throwing verifier as unauthorized", async () => {
    const verifier: EmailWebhookVerifier = {
      ...fakeVerifier(),
      verify: async () => {
        throw new Error("boom");
      },
    };
    const response = await handleEmailWebhook(post(), {
      readEnv: env(),
      rpc: rpcOf(),
      verifiers: verifiers(verifier),
    });
    expect(response.status).toBe(EmailWebhookStatus.Unauthorized);
  });

  it("verifies against the exact raw body", async () => {
    const verify = vi.fn(async () => true);
    const raw = '{ "a" :  1 }\n';
    await handleEmailWebhook(post(raw), {
      readEnv: env(),
      rpc: rpcOf(),
      verifiers: verifiers({ ...fakeVerifier(), verify }),
    });
    expect(verify).toHaveBeenCalledWith(expect.objectContaining({ rawBody: raw }));
  });

  it("rejects unparsable payloads, oversized bodies and other methods", async () => {
    const rpc = rpcOf();
    const deps = { readEnv: env(), rpc };
    expect(
      (await handleEmailWebhook(post(), { ...deps, verifiers: verifiers(fakeVerifier(null)) }))
        .status,
    ).toBe(EmailWebhookStatus.BadRequest);
    const many = Array.from({ length: EMAIL_WEBHOOK_MAX_EVENTS + 1 }, (_, i) =>
      event({ eventId: `e${i}` }),
    );
    expect(
      (await handleEmailWebhook(post(), { ...deps, verifiers: verifiers(fakeVerifier(many)) }))
        .status,
    ).toBe(EmailWebhookStatus.BadRequest);
    const big = "x".repeat(EMAIL_WEBHOOK_MAX_BODY_BYTES + 1);
    expect(
      (await handleEmailWebhook(post(big), { ...deps, verifiers: verifiers(fakeVerifier()) }))
        .status,
    ).toBe(EmailWebhookStatus.TooLarge);
    const get = new Request("https://shop.example/api/email/webhook");
    const response = await handleEmailWebhook(get, {
      ...deps,
      verifiers: verifiers(fakeVerifier()),
    });
    expect(response.status).toBe(EmailWebhookStatus.MethodNotAllowed);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stores the event with hash and masked domain only, then processes it", async () => {
    const rpc = rpcOf();
    const response = await handleEmailWebhook(post(), {
      readEnv: env(),
      rpc,
      verifiers: verifiers(fakeVerifier()),
    });
    expect(response.status).toBe(EmailWebhookStatus.Ok);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      ServiceRpc.EmailEventIngest,
      ServiceRpc.EmailEventProcess,
    ]);
    const hash = await recipientHashOf(SECRET, "ana.silva@example.pt");
    expect(rpc.mock.calls[0]?.[1]).toEqual({
      p_provider: "fake",
      p_event_id: "evt-1",
      p_type: "hard_bounce",
      p_recipient_hash: hash,
      p_recipient_domain: recipientDomainOf(ADDRESS),
      p_occurred_at: "2027-01-01T10:00:00Z",
    });
    const sentToDatabase = JSON.stringify(rpc.mock.calls).toLowerCase();
    expect(sentToDatabase).not.toContain("ana.silva");
    expect(sentToDatabase).not.toContain("@example.pt");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await recipientHashOf(SECRET, "  ANA.SILVA@example.PT ")).toBe(hash);
    expect(await recipientHashOf("other-secret", ADDRESS)).not.toBe(hash);
  });

  it("answers 2xx without processing again for an already processed duplicate", async () => {
    const rpc = rpcOf("processed");
    const response = await handleEmailWebhook(post(), {
      readEnv: env(),
      rpc,
      verifiers: verifiers(fakeVerifier()),
    });
    expect(response.status).toBe(EmailWebhookStatus.Ok);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([ServiceRpc.EmailEventIngest]);
  });

  it("reprocesses a stored but unprocessed duplicate", async () => {
    const rpc = rpcOf("received");
    await handleEmailWebhook(post(), { readEnv: env(), rpc, verifiers: verifiers(fakeVerifier()) });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.EmailEventProcess, { p_event: EVENT_UUID });
  });

  it("answers 500 so the provider retries when storing or processing fails, without logging the address", async () => {
    const failingStore = vi.fn(async () => {
      throw new Error(`db down for ${ADDRESS}`);
    });
    let response = await handleEmailWebhook(post(), {
      readEnv: env(),
      rpc: failingStore,
      verifiers: verifiers(fakeVerifier()),
    });
    expect(response.status).toBe(EmailWebhookStatus.ServerError);
    const failingProcess = vi.fn(async (name: string) => {
      if (name === ServiceRpc.EmailEventProcess) throw new Error("x");
      return { event_id: EVENT_UUID, state: "received", duplicate: false };
    });
    response = await handleEmailWebhook(post(), {
      readEnv: env(),
      rpc: failingProcess,
      verifiers: verifiers(fakeVerifier()),
    });
    expect(response.status).toBe(EmailWebhookStatus.ServerError);
    expect(JSON.stringify(vi.mocked(logError).mock.calls).toLowerCase()).not.toContain("ana.silva");
  });

  it("accepts out-of-order events (delivered after a bounce) as plain stored events", async () => {
    const rpc = rpcOf();
    const events = [
      event({ eventId: "b", type: EmailEventType.HardBounce }),
      event({ eventId: "d", type: EmailEventType.Delivered, occurredAt: "2027-01-01T09:00:00Z" }),
    ];
    const response = await handleEmailWebhook(post(), {
      readEnv: env(),
      rpc,
      verifiers: verifiers(fakeVerifier(events)),
    });
    expect(response.status).toBe(EmailWebhookStatus.Ok);
    expect(rpc).toHaveBeenCalledTimes(4);
  });
});

const sql = readFileSync("supabase/migrations/20270202002300_email_events_suppression.sql", "utf8");
const functions = [
  "email_event_ingest",
  "email_event_process",
  "email_suppression_check",
  "email_suppression_forget",
  "email_events_purge",
];

describe("email events and suppression SQL", () => {
  it("enables RLS and revokes every table grant", () => {
    for (const table of ["email_events", "email_suppressions"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
      expect(sql).toMatch(
        new RegExp(
          `revoke all on table public\\.${table} from public, anon, authenticated, service_role;`,
        ),
      );
    }
    expect(sql).not.toMatch(/create policy/i);
  });

  it("closes every function to everyone but service_role", () => {
    for (const name of functions) {
      expect(sql).toMatch(
        new RegExp(
          `revoke all on function public\\.${name}\\([^)]*\\) from public, anon, authenticated;`,
        ),
      );
      expect(sql).toMatch(
        new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to service_role;`),
      );
      expect(sql).not.toMatch(
        new RegExp(
          `grant execute on function public\\.${name}\\([^)]*\\) to (public|anon|authenticated)`,
        ),
      );
    }
    expect((sql.match(/security definer set search_path = public, pg_temp/g) ?? []).length).toBe(
      functions.length,
    );
  });

  it("keeps the event id unique and stores no address, body or subject", () => {
    expect(sql).toContain("unique (provider, provider_event_id)");
    const events = sql.slice(
      sql.indexOf("create table public.email_events"),
      sql.indexOf("create table public.email_suppressions"),
    );
    expect(events).not.toMatch(/\b(email|address|body|subject|recipient)\s+text\b/);
    expect(events).toContain("recipient_hash");
    expect(events).toContain("received_at");
    expect(events).toContain("processed_at");
  });

  it("purges events after 90 days and never purges suppressions there", () => {
    const purge = sql.slice(sql.indexOf("create function public.email_events_purge"));
    expect(purge).toContain("interval '90 days'");
    expect(purge).not.toContain("email_suppressions");
  });

  it("blocks transactional only on hard bounce and marketing on any reason", () => {
    const check = sql.slice(
      sql.indexOf("create function public.email_suppression_check"),
      sql.indexOf("create function public.email_suppression_forget"),
    );
    expect(check).toContain("(p_kind = 'marketing' or reason = 'hard_bounce')");
  });

  it("only suppresses on hard bounce and complaint and leaves newsletter rows alone", () => {
    expect(sql).toContain("v_event.event_type in ('hard_bounce', 'complaint')");
    expect(sql).not.toMatch(/(delete from|update) public\.newsletter_subscribers/);
  });
});
