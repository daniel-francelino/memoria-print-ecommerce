import { describe, expect, it, vi } from "vitest";
import {
  createEmailSendHandler as createRealEmailSendHandler,
  type EmailHandlerDeps,
} from "@/lib/shared/jobs/email-send";
import { createFakeEmailSender, createNotConfiguredEmailSender } from "@/lib/shared/email/sender";
import { buildNewsletterUnsubscribeToken } from "@/lib/shared/email/newsletter-unsubscribe-token";
import { classifyHttpStatus } from "@/lib/shared/email/http-sender";
import { renderEmail, resolveEmailLocale } from "@/lib/shared/email/templates";
import {
  EMAIL_MAX_ATTEMPTS,
  EMAIL_NOT_CONFIGURED,
  EmailKind,
  EmailLocale,
  EmailPermanentError,
  EmailProviderConfigError,
  EmailRetryableError,
  EmailTemplate,
  LatePaymentDecision,
} from "@/lib/shared/email/types";
import { JobDeferred, JobPermanentFailure, type JobContext } from "@/lib/shared/jobs/runner";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import * as loggerModule from "@/lib/shared/logger";

const createEmailSendHandler = (deps: EmailHandlerDeps) => {
  const handler = createRealEmailSendHandler(deps);
  return ((job, rpc) =>
    handler(job, (name, args) =>
      name === ServiceRpc.EmailSuppressionCheck
        ? Promise.resolve({ suppressed: false, reason: null })
        : rpc(name, args),
    )) as ReturnType<typeof createRealEmailSendHandler>;
};

const NOW = Date.parse("2027-01-01T12:00:00Z");
const CODE_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "abcdefghijklmnopqrstuvwx";
const env: Record<string, string> = {
  SITE_URL: "https://shop.example/",
  IP_HASH_SECRET: "test-secret",
};

const TOKEN_CLAIM = "claim-1";
const REVIEW_TOKEN = "ab12".repeat(16);
const REVIEW_SUBSCRIBER = "33333333-3333-4333-8333-333333333333";
const REVIEW_ITEM = "44444444-4444-4444-8444-444444444444";

const job = (
  payload: Record<string, unknown> | undefined,
  attempts = 1,
  maxAttempts?: number,
): JobContext => ({
  id: "job-1",
  kind: "email.send",
  attempts,
  signal: new AbortController().signal,
  claimToken: TOKEN_CLAIM,
  ...(payload ? { payload } : {}),
  ...(maxAttempts ? { maxAttempts } : {}),
});

const trackingPayload = (expiresAt = "2027-01-01T12:15:00Z") => ({
  template: EmailTemplate.TrackingCode,
  to: "ana@example.pt",
  locale: "pt-PT",
  orderCode: "OS-2027-0001",
  codeId: CODE_ID,
  code: "123456",
  expiresAt,
  ttlMinutes: 15,
});

const build = (live = true) => {
  const sender = createFakeEmailSender();
  const rpc = vi.fn(async (name: string) =>
    name === ServiceRpc.ShopTrackingCodeLive ? live : undefined,
  );
  const handler = createEmailSendHandler({ sender, readEnv: (name) => env[name], now: () => NOW });
  return { sender, rpc, handler };
};

describe("email.send handler, account code", () => {
  const accountPayload = (expiresAt = "2027-01-01T12:15:00Z") => ({
    template: EmailTemplate.AccountCode,
    to: "ana@example.pt",
    locale: "pt",
    codeId: CODE_ID,
    code: "654321",
    expiresAt,
    ttlMinutes: 10,
  });

  it("sends a live code and scrubs the payload", async () => {
    const sender = createFakeEmailSender();
    const rpc = vi.fn(async (name: string) =>
      name === ServiceRpc.CustomerLoginCodeLive ? true : undefined,
    );
    const handler = createEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    await handler(job(accountPayload()), rpc);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]?.text).toContain("654321");
    expect(sender.sent[0]?.text).toContain("10 minutos");
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("does not send a dead or expired code but still scrubs", async () => {
    const sender = createFakeEmailSender();
    const dead = vi.fn(async () => false);
    const handler = createEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    await handler(job(accountPayload()), dead);
    await handler(job(accountPayload("2027-01-01T11:59:00Z")), dead);
    expect(sender.sent).toHaveLength(0);
    expect(dead).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });
});

describe("email.send handler", () => {
  it("sends the tracking code in the order locale, keyed by the job id, then scrubs the payload", async () => {
    const { sender, rpc, handler } = build();
    await handler(job(trackingPayload()), rpc);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({ to: "ana@example.pt", idempotencyKey: "job-1" });
    expect(sender.sent[0]?.text).toContain("123456");
    expect(sender.sent[0]?.subject).toContain("OS-2027-0001");
    expect(sender.sent[0]).not.toHaveProperty("headers");
    expect(sender.sent[0]).not.toHaveProperty("replyTo");
    expect(sender.sent[0]?.html).toContain("123456");
    expect(Object.keys(sender.sent[0] ?? {}).sort()).toEqual([
      "html",
      "idempotencyKey",
      "kind",
      "subject",
      "tags",
      "text",
      "to",
    ]);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("voids an expired code: nothing is sent and the payload is scrubbed", async () => {
    const { sender, rpc, handler } = build();
    await handler(job(trackingPayload("2027-01-01T11:59:00Z")), rpc);
    expect(sender.sent).toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("does nothing for a scrubbed or empty payload (already sent or voided)", async () => {
    const { sender, rpc, handler } = build();
    await handler(job({}), rpc);
    await handler(job(undefined), rpc);
    expect(sender.sent).toHaveLength(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("builds the waitlist links from SITE_URL without a double slash", async () => {
    const { sender, rpc, handler } = build();
    await handler(
      job({
        template: EmailTemplate.WaitlistConfirmation,
        to: "a@b.co",
        locale: "en",
        token: TOKEN,
      }),
      rpc,
    );
    expect(sender.sent[0]?.text).toContain(
      `https://shop.example/shop/waitlist/confirm?token=${TOKEN}`,
    );
    expect(sender.sent[0]?.text).toContain(
      `https://shop.example/shop/waitlist/forget?token=${TOKEN}`,
    );
  });

  it("builds the newsletter confirm and unsubscribe links from SITE_URL", async () => {
    const { sender, rpc, handler } = build();
    const subscriberId = "22222222-2222-4222-8222-222222222222";
    const unsubscribeToken = await buildNewsletterUnsubscribeToken("test-secret", subscriberId);
    await handler(
      job({
        template: EmailTemplate.NewsletterConfirm,
        to: "a@b.co",
        locale: "es",
        token: TOKEN,
        subscriberId,
      }),
      rpc,
    );
    expect(sender.sent[0]?.text).toContain(
      `https://shop.example/newsletter/confirm?token=${TOKEN}`,
    );
    expect(sender.sent[0]?.text).toContain(
      `https://shop.example/newsletter/unsubscribe?token=${unsubscribeToken}`,
    );
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
  });

  it("fails closed without SITE_URL and keeps the payload until the last attempt", async () => {
    const sender = createFakeEmailSender();
    const rpc = vi.fn(async () => undefined);
    const handler = createEmailSendHandler({ sender, readEnv: () => undefined, now: () => NOW });
    const payload = {
      template: EmailTemplate.WaitlistConfirmation,
      to: "a@b.co",
      locale: "en",
      token: TOKEN,
    };
    await expect(handler(job(payload), rpc)).rejects.toThrow("site_url_missing");
    expect(rpc).not.toHaveBeenCalled();
    await expect(handler(job(payload, EMAIL_MAX_ATTEMPTS), rpc)).rejects.toThrow();
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
    expect(sender.sent).toHaveLength(0);
  });

  it("defers without counting an attempt while no sender is configured, even on the last attempt", async () => {
    const rpc = vi.fn(async () => true);
    const handler = createEmailSendHandler({
      sender: createNotConfiguredEmailSender(),
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    const error = await handler(
      job(trackingPayload("2027-01-01T14:00:00Z"), EMAIL_MAX_ATTEMPTS),
      rpc,
    ).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(JobDeferred);
    expect((error as JobDeferred).seconds).toBe(3600);
    expect((error as Error).message).not.toContain("123456");
    expect(rpc).not.toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
    expect(EMAIL_NOT_CONFIGURED).toBe("email_not_configured");
  });

  it("scrubs instead of deferring when a code would die before the next run", async () => {
    const rpc = vi.fn(async () => true);
    const handler = createEmailSendHandler({
      sender: createNotConfiguredEmailSender(),
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    await expect(handler(job(trackingPayload()), rpc)).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
    rpc.mockClear();
    await expect(
      handler(
        job({
          template: EmailTemplate.AccountCode,
          to: "ana@example.pt",
          locale: "pt",
          codeId: CODE_ID,
          code: "654321",
          expiresAt: "2027-01-01T12:10:00Z",
          ttlMinutes: 10,
        }),
        rpc,
      ),
    ).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("skips a tracking code that was already used or voided and scrubs", async () => {
    const { sender, rpc, handler } = build(false);
    await handler(job(trackingPayload()), rpc);
    expect(sender.sent).toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("uses the job max attempts and refuses a non-https tracking url", async () => {
    const { sender, rpc, handler } = build();
    sender.failNext(new Error("provider down"));
    await expect(handler(job(trackingPayload(), 3, 3), rpc)).rejects.toThrow();
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
    const shipping = {
      template: EmailTemplate.ShippingNotice,
      to: "a@b.co",
      locale: "en",
      orderCode: "OS-1",
      trackingUrl: "http://t.example/1",
    };
    await expect(handler(job(shipping), rpc)).rejects.toThrow();
  });

  it("sends the delivery notice in pt-BR with the order number and no name", async () => {
    const { sender, rpc, handler } = build();
    await handler(
      job({
        template: EmailTemplate.DeliveryNotice,
        to: "ana@example.com",
        locale: "pt-BR",
        orderCode: "OS-9",
      }),
      rpc,
    );
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]?.subject).toContain("OS-9");
    expect(sender.sent[0]?.text).not.toMatch(/compre|promoÃ§Ã£o|exclusivo/i);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
  });

  it("sends support e-mails with the account ticket link and nothing else, then scrubs", async () => {
    for (const template of [EmailTemplate.SupportReceived, EmailTemplate.SupportReply]) {
      const { sender, rpc, handler } = build();
      await handler(
        job({
          template,
          to: "ana@example.pt",
          locale: "pt-BR",
          ticketNumber: 42,
          subject: "SECRET SUBJECT",
          body: "SECRET BODY",
        }),
        rpc,
      );
      expect(sender.sent).toHaveLength(1);
      const mail = sender.sent[0];
      expect(mail?.text).toContain("https://shop.example/pt/conta/apoio/42");
      expect(mail?.text).not.toContain("?token");
      expect(`${mail?.subject} ${mail?.text}`).not.toMatch(/SECRET/);
      expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
        p_id: "job-1",
        p_token: TOKEN_CLAIM,
      });
    }
  });

  it("renders support e-mails in pt-PT when the account locale is pt", async () => {
    const { sender, rpc, handler } = build();
    await handler(
      job({ template: EmailTemplate.SupportReply, to: "a@b.co", locale: "pt", ticketNumber: 3 }),
      rpc,
    );
    expect(sender.sent[0]?.subject).toContain("A nossa equipa respondeu");
  });

  it("rejects a bad support payload without sending and keeps the error free of the payload", async () => {
    const { sender, rpc, handler } = build();
    for (const bad of [
      { template: EmailTemplate.SupportReceived, to: "a@b.co", locale: "pt" },
      { template: EmailTemplate.SupportReply, to: "a@b.co", locale: "pt", ticketNumber: 0 },
      { template: EmailTemplate.SupportReply, to: "a@b.co", locale: "pt", ticketNumber: "7" },
      { template: EmailTemplate.SupportReply, to: "not-mail", locale: "pt", ticketNumber: 7 },
    ]) {
      await expect(handler(job(bad), rpc)).rejects.toThrow();
    }
    expect(sender.sent).toHaveLength(0);
    await expect(
      handler(
        job(
          { template: EmailTemplate.SupportReply, to: "a@b.co", locale: "pt" },
          EMAIL_MAX_ATTEMPTS,
        ),
        rpc,
      ),
    ).rejects.toThrow();
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
  });

  it("fails closed for support e-mails without SITE_URL", async () => {
    const sender = createFakeEmailSender();
    const handler = createEmailSendHandler({ sender, readEnv: () => undefined, now: () => NOW });
    await expect(
      handler(
        job({
          template: EmailTemplate.SupportReceived,
          to: "a@b.co",
          locale: "en",
          ticketNumber: 1,
        }),
        vi.fn(async () => undefined),
      ),
    ).rejects.toThrow("site_url_missing");
    expect(sender.sent).toHaveLength(0);
  });

  it("scrubs after the final failed attempt and rejects an invalid payload", async () => {
    const { sender, rpc, handler } = build();
    sender.failNext(new Error("provider down"));
    await expect(handler(job(trackingPayload(), EMAIL_MAX_ATTEMPTS), rpc)).rejects.toThrow(
      "provider down",
    );
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
    await expect(handler(job({ template: "nope", to: "x" }), rpc)).rejects.toThrow();
    await expect(handler(job({ ...trackingPayload(), code: "12" }), rpc)).rejects.toThrow();
    expect(sender.sent).toHaveLength(0);
  });

  it("keeps the payload when a non-final attempt fails, so the retry can send", async () => {
    const { sender, rpc, handler } = build();
    sender.failNext(new Error("provider down"));
    await expect(handler(job(trackingPayload(), 2), rpc)).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
    await handler(job(trackingPayload(), 3), rpc);
    expect(sender.sent).toHaveLength(1);
  });

  it("stops on an aborted signal before touching the sender", async () => {
    const { sender, rpc, handler } = build();
    const controller = new AbortController();
    controller.abort();
    await expect(
      handler({ ...job(trackingPayload()), signal: controller.signal }, rpc),
    ).rejects.toBeDefined();
    expect(sender.sent).toHaveLength(0);
  });
});

describe("email.send handler, provider errors", () => {
  it("scrubs and marks a permanent provider error as a permanent job failure", async () => {
    const { sender, rpc, handler } = build();
    sender.failNext(new EmailPermanentError("email_http_status:400"));
    const error = await handler(job(trackingPayload()), rpc).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(JobPermanentFailure);
    expect((error as Error).message).not.toContain("ana@example.pt");
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("keeps the payload on a retryable error and reuses the job id as idempotency key", async () => {
    const { sender, rpc, handler } = build();
    sender.failNext(new EmailRetryableError("email_http_status:503"));
    const error = await handler(job(trackingPayload()), rpc).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(EmailRetryableError);
    expect(rpc).not.toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
    await handler(job(trackingPayload(), 2), rpc);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({
      idempotencyKey: "job-1",
      kind: EmailKind.Transactional,
      tags: { template: EmailTemplate.TrackingCode },
    });
  });
});

describe("email templates", () => {
  it("falls back to English for an unknown locale and keeps the three supported ones", () => {
    expect(resolveEmailLocale("es")).toBe(EmailLocale.En);
    expect(resolveEmailLocale("pt")).toBe(EmailLocale.PtPt);
    expect(resolveEmailLocale("pt-BR")).toBe(EmailLocale.PtBr);
    expect(resolveEmailLocale("pt-PT")).toBe(EmailLocale.PtPt);
  });

  it("renders the order confirmation with the formatted total per locale", () => {
    const input = {
      template: EmailTemplate.OrderConfirmation,
      orderCode: "OS-1",
      totalCents: 12345,
      currency: "EUR",
    } as const;
    expect(renderEmail("en", input).text).toContain("123.45");
    expect(renderEmail("pt-PT", input).subject).toContain("OS-1");
    expect(renderEmail("pt-BR", input).text).toContain("123,45");
  });

  it("renders the shipping notice with and without a tracking link", () => {
    const base = { template: EmailTemplate.ShippingNotice, orderCode: "OS-1" } as const;
    expect(renderEmail("en", { ...base, trackingUrl: "https://t.example/1" }).text).toContain(
      "https://t.example/1",
    );
    expect(renderEmail("en", { ...base, trackingUrl: null }).text).not.toContain("http");
  });

  it("renders the tracking code only when present", () => {
    const base = {
      template: EmailTemplate.ShippingNotice,
      orderCode: "OS-1",
      trackingUrl: null,
    } as const;
    expect(renderEmail("pt-BR", { ...base, trackingCode: "AB123" }).text).toContain("AB123");
    expect(renderEmail("pt-BR", base).text).not.toContain("rastreio:");
  });
});

describe("email.send handler, suppression", () => {
  const deliveryPayload = () => ({
    template: EmailTemplate.DeliveryNotice,
    to: "ana@example.pt",
    locale: "pt-BR",
    orderCode: "OS-2027-0001",
  });

  const suppressionRpc = (answer: unknown) =>
    vi.fn(async (name: string, _args?: unknown) =>
      name === ServiceRpc.EmailSuppressionCheck ? answer : undefined,
    );

  it("skips a suppressed recipient, scrubs, completes without retry and sends nothing", async () => {
    const sender = createFakeEmailSender();
    const rpc = suppressionRpc({ suppressed: true, reason: "hard_bounce" });
    const handler = createRealEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    await expect(handler(job(deliveryPayload()), rpc)).resolves.toBeUndefined();
    expect(sender.sent).toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("asks with a hash and the kind, never the address", async () => {
    const sender = createFakeEmailSender();
    const rpc = suppressionRpc({ suppressed: false, reason: null });
    const handler = createRealEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    await handler(job(deliveryPayload()), rpc);
    const call = rpc.mock.calls.find(([name]) => name === ServiceRpc.EmailSuppressionCheck);
    expect(JSON.stringify(call)).not.toContain("ana@example.pt");
    expect(call?.[1]).toMatchObject({ p_kind: EmailKind.Transactional });
    expect(sender.sent).toHaveLength(1);
  });

  it("passes the marketing kind to the check and never sends a suppressed marketing mail", async () => {
    const sender = createFakeEmailSender();
    const rpc = suppressionRpc({ suppressed: true, reason: "complaint" });
    const handler = createRealEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
      kindOf: () => EmailKind.Marketing,
    });
    await handler(job(deliveryPayload()), rpc);
    expect(rpc).toHaveBeenCalledWith(
      ServiceRpc.EmailSuppressionCheck,
      expect.objectContaining({ p_kind: EmailKind.Marketing }),
    );
    expect(sender.sent).toHaveLength(0);
  });

  it("fails closed and retries when the check fails or answers garbage", async () => {
    const sender = createFakeEmailSender();
    const handler = createRealEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    await expect(handler(job(deliveryPayload()), suppressionRpc(undefined))).rejects.toThrow();
    await expect(
      handler(
        job(deliveryPayload()),
        vi.fn(async () => Promise.reject(new Error("down"))),
      ),
    ).rejects.toThrow("down");
    expect(sender.sent).toHaveLength(0);
  });
});

describe("email.send handler, provider account errors and scrub failures", () => {
  const LATE_EXPIRY = "2027-01-01T20:00:00Z";
  const scrubCalls = (rpc: ReturnType<typeof vi.fn>) =>
    rpc.mock.calls.filter(([name]) => name === ServiceRpc.JobsScrubPayload);

  it("defers a login code on an account error (401/402/403/404) without scrubbing", async () => {
    for (const status of [401, 402, 403, 404]) {
      const { sender, rpc, handler } = build();
      sender.failNext(new EmailProviderConfigError(`email_http_status:${status}`));
      await expect(handler(job(trackingPayload(LATE_EXPIRY)), rpc)).rejects.toBeInstanceOf(
        JobDeferred,
      );
      expect(scrubCalls(rpc)).toHaveLength(0);
    }
  });

  it("logs a constant reason for a provider configuration error", async () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    const { sender, rpc, handler } = build();
    sender.failNext(new EmailProviderConfigError("email_http_status:401"));
    await expect(handler(job(trackingPayload(LATE_EXPIRY)), rpc)).rejects.toBeInstanceOf(
      JobDeferred,
    );
    expect(spy).toHaveBeenCalledWith(
      "email_provider_config",
      "email_http_status:401",
      EmailTemplate.TrackingCode,
    );
    spy.mockRestore();
  });

  it("defers a 422 provider response without scrubbing while the code is still valid", async () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    const { sender, rpc, handler } = build();
    sender.failNext(classifyHttpStatus(422));
    await expect(handler(job(trackingPayload(LATE_EXPIRY)), rpc)).rejects.toBeInstanceOf(
      JobDeferred,
    );
    expect(rpc).not.toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, expect.anything());
    expect(spy).toHaveBeenCalledWith(
      "email_provider_config",
      "email_http_status:422",
      EmailTemplate.TrackingCode,
    );
    spy.mockRestore();
  });

  it("logs a constant reason and retries the scrub when a permanent failure cannot scrub", async () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    const { sender, handler } = build();
    sender.failNext(new EmailPermanentError("email_http_status:400"));
    const rpc = vi.fn(async (name: string) => {
      if (name === ServiceRpc.JobsScrubPayload) throw new Error("rpc down ana@example.pt");
      return name === ServiceRpc.ShopTrackingCodeLive ? true : undefined;
    });
    const error = await handler(job(trackingPayload()), rpc).catch((caught: unknown) => caught);
    expect(error).not.toBeInstanceOf(JobPermanentFailure);
    expect((error as Error).message).toBe("email_scrub_failed");
    expect(spy).toHaveBeenCalledWith(
      "email_scrub_failed",
      "email_scrub_failed",
      EmailTemplate.TrackingCode,
    );
    expect(JSON.stringify(spy.mock.calls)).not.toContain("ana@example.pt");
    spy.mockRestore();
  });

  it("logs a constant reason when the final-attempt scrub fails and keeps the original error", async () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    const { sender, handler } = build();
    sender.failNext(new Error("provider down"));
    const rpc = vi.fn(async (name: string) => {
      if (name === ServiceRpc.JobsScrubPayload) throw new Error("rpc down");
      return name === ServiceRpc.ShopTrackingCodeLive ? true : undefined;
    });
    await expect(handler(job(trackingPayload(), EMAIL_MAX_ATTEMPTS), rpc)).rejects.toThrow(
      "provider down",
    );
    expect(spy).toHaveBeenCalledWith(
      "email_scrub_failed",
      "email_scrub_failed",
      EmailTemplate.TrackingCode,
    );
    spy.mockRestore();
  });
});

describe("email.send handler, html allowlist", () => {
  const SUBSCRIBER_ID = "22222222-2222-4222-8222-222222222222";
  const BASE_KEYS = ["idempotencyKey", "kind", "subject", "tags", "text", "to"];
  const to = "ana@example.pt";
  const locale = "pt-PT";
  const cases: { template: EmailTemplate; payload: Record<string, unknown>; html: boolean }[] = [
    {
      template: EmailTemplate.AccountCode,
      payload: {
        codeId: CODE_ID,
        code: "654321",
        expiresAt: "2027-01-01T12:15:00Z",
        ttlMinutes: 10,
      },
      html: true,
    },
    { template: EmailTemplate.TrackingCode, payload: trackingPayload(), html: true },
    {
      template: EmailTemplate.AccountSecurityNotice,
      payload: { event: "password_changed" },
      html: true,
    },
    {
      template: EmailTemplate.NewsletterConfirm,
      payload: { token: TOKEN, subscriberId: SUBSCRIBER_ID },
      html: true,
    },
    { template: EmailTemplate.WaitlistConfirmation, payload: { token: TOKEN }, html: true },
    { template: EmailTemplate.SupportReceived, payload: { ticketNumber: 5 }, html: true },
    { template: EmailTemplate.SupportReply, payload: { ticketNumber: 5 }, html: true },
    {
      template: EmailTemplate.OrderConfirmation,
      payload: { orderCode: "OS-1", totalCents: 1000, currency: "EUR" },
      html: false,
    },
    {
      template: EmailTemplate.ShippingNotice,
      payload: { orderCode: "OS-1", trackingUrl: "https://t.example/1" },
      html: false,
    },
    { template: EmailTemplate.ProductionNotice, payload: { orderCode: "OS-1" }, html: false },
    { template: EmailTemplate.DeliveryNotice, payload: { orderCode: "OS-1" }, html: false },
    {
      template: EmailTemplate.LatePaymentDecision,
      payload: {
        orderCode: "OS-1",
        amountCents: 1000,
        currency: "EUR",
        decision: LatePaymentDecision.OrderAccepted,
      },
      html: false,
    },
    { template: EmailTemplate.OrderCancelled, payload: { orderCode: "OS-1" }, html: false },
    {
      template: EmailTemplate.PaymentReminder,
      payload: {
        orderCode: "OS-1",
        checkoutId: "00000000-0000-4000-8000-000000000042",
        totalCents: 1000,
        currency: "EUR",
      },
      html: true,
    },
    {
      template: EmailTemplate.ReviewRequest,
      payload: {
        productName: "Serra da Estrela A3",
        token: REVIEW_TOKEN,
        subscriberId: REVIEW_SUBSCRIBER,
        orderItemId: REVIEW_ITEM,
      },
      html: true,
    },
  ];

  const run = async (template: EmailTemplate, payload: Record<string, unknown>) => {
    const sender = createFakeEmailSender();
    const rpc = vi.fn(async (name: string) =>
      name === ServiceRpc.CustomerLoginCodeLive ||
      name === ServiceRpc.ShopTrackingCodeLive ||
      name === ServiceRpc.ShopPaymentReminderLive ||
      name === ServiceRpc.ReviewRequestLive
        ? true
        : undefined,
    );
    const handler = createEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    await handler(job({ ...payload, template, to, locale }), rpc);
    return { sender, rpc, mail: sender.sent[0] };
  };

  it("covers every template exactly once", () => {
    expect(cases.map((entry) => entry.template).sort()).toEqual(
      Object.values(EmailTemplate).sort(),
    );
  });

  for (const entry of cases) {
    it(`${entry.template}: ${entry.html ? "sends html with text" : "stays text-only"}`, async () => {
      const { sender, rpc, mail } = await run(entry.template, entry.payload);
      expect(sender.sent).toHaveLength(1);
      const expected = [
        ...BASE_KEYS,
        ...(entry.html ? ["html"] : []),
        ...(entry.template === EmailTemplate.NewsletterConfirm ||
        entry.template === EmailTemplate.ReviewRequest
          ? ["headers"]
          : []),
      ].sort();
      expect(Object.keys(mail ?? {}).sort()).toEqual(expected);
      expect(mail?.text.length).toBeGreaterThan(0);
      expect(mail?.idempotencyKey).toBe(
        entry.template === EmailTemplate.ReviewRequest
          ? "review_request:44444444-4444-4444-8444-444444444444"
          : "job-1",
      );
      expect(mail?.tags).toEqual({ template: entry.template });
      if (entry.html) expect(mail?.html).toMatch(/^<!doctype html>/i);
      expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
        p_id: "job-1",
        p_token: TOKEN_CLAIM,
      });
    });
  }

  it("keeps code mails free of links and sends the code once in each part", async () => {
    for (const entry of cases.slice(0, 2)) {
      const { mail } = await run(entry.template, entry.payload);
      const code = String(entry.payload["code"]);
      expect(mail?.html).not.toMatch(/<a[\s>]/i);
      expect(mail?.html?.match(new RegExp(code, "g"))).toHaveLength(1);
      expect(mail?.text.match(new RegExp(code, "g"))).toHaveLength(1);
    }
  });

  it("adds the https one-click List-Unsubscribe headers to the newsletter confirmation", async () => {
    const { mail } = await run(EmailTemplate.NewsletterConfirm, {
      token: TOKEN,
      subscriberId: SUBSCRIBER_ID,
    });
    const unsubscribeToken = await buildNewsletterUnsubscribeToken("test-secret", SUBSCRIBER_ID);
    expect(mail?.headers).toEqual({
      "List-Unsubscribe": `<https://shop.example/api/email/unsubscribe?token=${unsubscribeToken}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(mail?.html).toContain(`newsletter/unsubscribe?token=${unsubscribeToken}`);
  });

  it("omits headers when the unsubscribe url is not https", async () => {
    const sender = createFakeEmailSender();
    const handler = createEmailSendHandler({
      sender,
      readEnv: (name) => (name === "SITE_URL" ? "http://localhost:3000" : env[name]),
      now: () => NOW,
    });
    await handler(
      job({
        template: EmailTemplate.NewsletterConfirm,
        to,
        locale,
        token: TOKEN,
        subscriberId: SUBSCRIBER_ID,
      }),
      vi.fn(async () => undefined),
    );
    expect(sender.sent[0]).not.toHaveProperty("headers");
  });

  it("never logs the code or the address when html is sent", async () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    const { sender, handler } = build();
    sender.failNext(new EmailProviderConfigError("email_http_status:401"));
    const payload = {
      template: EmailTemplate.AccountCode,
      to,
      locale,
      codeId: CODE_ID,
      code: "654321",
      expiresAt: "2027-01-01T20:00:00Z",
      ttlMinutes: 10,
    };
    await expect(
      handler(
        job(payload),
        vi.fn(async () => true),
      ),
    ).rejects.toBeInstanceOf(JobDeferred);
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/654321|ana@example\.pt/);
    spy.mockRestore();
  });
});

describe("email.send handler, review request", () => {
  const reviewPayload = (extra: Record<string, unknown> = {}) => ({
    template: EmailTemplate.ReviewRequest,
    to: "ana@example.pt",
    locale: "pt-PT",
    orderCode: "OS-2027-0001",
    productName: "Serra da Estrela A3",
    token: REVIEW_TOKEN,
    subscriberId: REVIEW_SUBSCRIBER,
    orderItemId: REVIEW_ITEM,
    ...extra,
  });
  const suppressionRpc = (suppressed: boolean, live = true) =>
    vi.fn(async (name: string, _args?: unknown) =>
      name === ServiceRpc.EmailSuppressionCheck
        ? { suppressed, reason: suppressed ? "complaint" : null }
        : name === ServiceRpc.ReviewRequestLive
          ? live
          : undefined,
    );
  const handlerOf = (sender = createFakeEmailSender()) => ({
    sender,
    handler: createRealEmailSendHandler({ sender, readEnv: (name) => env[name], now: () => NOW }),
  });

  it("sends the marketing kind with the review link, unsubscribe headers and scrubs the token", async () => {
    const { sender, handler } = handlerOf();
    const rpc = suppressionRpc(false);
    await handler(job(reviewPayload()), rpc);
    const mail = sender.sent[0];
    const unsubscribeToken = await buildNewsletterUnsubscribeToken(
      "test-secret",
      REVIEW_SUBSCRIBER,
    );
    expect(mail?.kind).toBe(EmailKind.Marketing);
    expect(mail?.text).toContain(`https://shop.example/pt/review#token=${REVIEW_TOKEN}`);
    expect(mail?.html).toContain(`https://shop.example/pt/review#token=${REVIEW_TOKEN}`);
    expect(mail?.headers).toEqual({
      "List-Unsubscribe": `<https://shop.example/api/email/unsubscribe?token=${unsubscribeToken}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(rpc).toHaveBeenCalledWith(
      ServiceRpc.EmailSuppressionCheck,
      expect.objectContaining({ p_kind: EmailKind.Marketing }),
    );
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("uses the language of the locale in the link", async () => {
    const { sender, handler } = handlerOf();
    await handler(job(reviewPayload({ locale: "en" })), suppressionRpc(false));
    expect(sender.sent[0]?.text).toContain(`https://shop.example/en/review#token=${REVIEW_TOKEN}`);
  });

  it("sends nothing to a suppressed recipient and still scrubs the token", async () => {
    const { sender, handler } = handlerOf();
    const rpc = suppressionRpc(true);
    await expect(handler(job(reviewPayload()), rpc)).resolves.toBeUndefined();
    expect(sender.sent).toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("sends nothing and releases the token when the request is no longer live", async () => {
    const { sender, handler } = handlerOf();
    const rpc = suppressionRpc(false, false);
    await handler(job(reviewPayload()), rpc);
    expect(sender.sent).toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.ReviewRequestSendFailed, {
      p_item: REVIEW_ITEM,
      p_token: REVIEW_TOKEN,
      p_outcome: "dropped",
    });
  });

  it("never sends the marketing e-mail without a subscriber id", async () => {
    const { sender, handler } = handlerOf();
    await handler(job(reviewPayload({ subscriberId: undefined })), suppressionRpc(false));
    expect(sender.sent).toHaveLength(0);
  });

  it("reports a suppressed recipient so the token is released", async () => {
    const { handler } = handlerOf();
    const rpc = suppressionRpc(true);
    await handler(job(reviewPayload()), rpc);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.ReviewRequestSendFailed, {
      p_item: REVIEW_ITEM,
      p_token: REVIEW_TOKEN,
      p_outcome: "suppressed",
    });
  });

  it("rejects a malformed token or product name without sending", async () => {
    const { sender, handler } = handlerOf();
    await expect(
      handler(job(reviewPayload({ token: "short" })), suppressionRpc(false)),
    ).rejects.toThrow();
    await expect(
      handler(job(reviewPayload({ productName: "A\nBcc: x" })), suppressionRpc(false)),
    ).rejects.toThrow();
    expect(sender.sent).toHaveLength(0);
  });
});

describe("email.send handler, order cancelled", () => {
  const cancelledPayload = (locale = "pt-PT") => ({
    template: EmailTemplate.OrderCancelled,
    to: "ana@example.pt",
    locale,
    orderCode: "OS-2027-0009",
  });

  it("sends the notice with the account order link and no amount, then scrubs", async () => {
    const { sender, rpc, handler } = build();
    await handler(job({ ...cancelledPayload(), totalCents: 1999, note: "SECRET" }), rpc);
    expect(sender.sent).toHaveLength(1);
    const mail = sender.sent[0];
    expect(mail?.subject).toBe("A sua encomenda OS-2027-0009 foi cancelada");
    expect(mail?.text).toContain("https://shop.example/pt/conta/pedidos/OS-2027-0009");
    expect(`${mail?.subject} ${mail?.text}`).not.toMatch(/SECRET|1999|19[,.]99|\u20AC/);
    expect(mail?.tags).toEqual({ template: EmailTemplate.OrderCancelled });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("rejects a payload without an order number and fails closed without SITE_URL", async () => {
    const { sender, rpc, handler } = build();
    await expect(handler(job({ ...cancelledPayload(), orderCode: "" }), rpc)).rejects.toThrow();
    const noSite = createEmailSendHandler({ sender, readEnv: () => undefined, now: () => NOW });
    await expect(noSite(job(cancelledPayload()), rpc)).rejects.toThrow();
    expect(sender.sent).toHaveLength(0);
  });
});

describe("email.send handler, late payment decision", () => {
  const decisionPayload = (decision: string, extra: Record<string, unknown> = {}) => ({
    template: EmailTemplate.LatePaymentDecision,
    to: "ana@example.pt",
    locale: "pt-PT",
    orderCode: "OS-2027-0009",
    amountCents: 1999,
    currency: "EUR",
    decision,
    ...extra,
  });

  it("sends the refund notice with no link and scrubs", async () => {
    const { sender, rpc, handler } = build();
    await handler(
      job(decisionPayload(LatePaymentDecision.RefundRequested, { note: "SECRET" })),
      rpc,
    );
    const mail = sender.sent[0];
    expect(mail?.subject).toBe("Vamos reembolsar o pagamento do pedido OS-2027-0009");
    expect(mail?.text).toMatch(/19,99/);
    expect(`${mail?.subject} ${mail?.text}`).not.toMatch(/SECRET/);
    expect(mail?.tags).toEqual({ template: EmailTemplate.LatePaymentDecision });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("sends the accepted notice", async () => {
    const { sender, rpc, handler } = build();
    await handler(job(decisionPayload(LatePaymentDecision.OrderAccepted)), rpc);
    expect(sender.sent[0]?.subject).toBe("O seu pedido OS-2027-0009 estÃ¡ confirmado");
  });

  it.each([
    ["unknown decision", decisionPayload("other")],
    ["zero amount", decisionPayload(LatePaymentDecision.RefundRequested, { amountCents: 0 })],
    ["bad currency", decisionPayload(LatePaymentDecision.RefundRequested, { currency: "EURO" })],
    ["bad recipient", decisionPayload(LatePaymentDecision.RefundRequested, { to: "nope" })],
  ])("rejects an invalid payload: %s", async (_name, payload) => {
    const { sender, rpc, handler } = build();
    await expect(handler(job(payload), rpc)).rejects.toThrow();
    expect(sender.sent).toHaveLength(0);
  });
});

describe("email.send handler, payment reminder", () => {
  const CHECKOUT = "00000000-0000-4000-8000-000000000042";
  const reminderPayload = (extra: Record<string, unknown> = {}) => ({
    template: EmailTemplate.PaymentReminder,
    to: "ana@example.pt",
    locale: "pt-PT",
    orderCode: "OS-2027-0009",
    checkoutId: CHECKOUT,
    totalCents: 1999,
    currency: "EUR",
    ...extra,
  });
  const buildReminder = (live: boolean) => {
    const sender = createFakeEmailSender();
    const rpc = vi.fn(async (name: string) =>
      name === ServiceRpc.ShopPaymentReminderLive ? live : undefined,
    );
    const handler = createEmailSendHandler({
      sender,
      readEnv: (name) => env[name],
      now: () => NOW,
    });
    return { sender, rpc, handler };
  };

  it("re-checks the order, sends the account link with the checkout id and scrubs", async () => {
    const { sender, rpc, handler } = buildReminder(true);
    await handler(job(reminderPayload()), rpc);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.ShopPaymentReminderLive, { p_checkout: CHECKOUT });
    const mail = sender.sent[0];
    expect(mail?.kind).toBe("transactional");
    expect(mail?.subject).toBe("O seu pedido OS-2027-0009 está à espera de pagamento");
    expect(mail?.text).toContain("https://shop.example/pt/conta/pedidos/OS-2027-0009");
    expect(mail?.text).not.toContain(CHECKOUT);
    expect(mail?.text).toMatch(/19,99/);
    expect(mail?.tags).toEqual({ template: EmailTemplate.PaymentReminder });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it("drops and scrubs the job when the order is no longer awaiting payment", async () => {
    const { sender, rpc, handler } = buildReminder(false);
    await handler(job(reminderPayload()), rpc);
    expect(sender.sent).toHaveLength(0);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.JobsScrubPayload, {
      p_id: "job-1",
      p_token: TOKEN_CLAIM,
    });
  });

  it.each([
    ["no checkout id", reminderPayload({ checkoutId: "x" })],
    ["zero amount", reminderPayload({ totalCents: 0 })],
    ["bad recipient", reminderPayload({ to: "nope" })],
  ])("rejects an invalid payload: %s", async (_name, payload) => {
    const { sender, rpc, handler } = buildReminder(true);
    await expect(handler(job(payload), rpc)).rejects.toThrow();
    expect(sender.sent).toHaveLength(0);
  });
});
