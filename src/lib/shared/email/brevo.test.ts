import { describe, expect, it, vi } from "vitest";
import { buildBrevoRequest, createBrevoEmailSender } from "@/lib/shared/email/brevo-sender";
import { EmailEnv } from "@/lib/shared/email/config";
import { createEmailSender } from "@/lib/shared/email/factory";
import {
  EmailKind,
  EmailNotConfiguredError,
  EmailPermanentError,
  EmailTemplate,
  type EmailMessage,
} from "@/lib/shared/email/types";
import { createBrevoWebhookVerifier } from "@/lib/shared/jobs/email-webhook-brevo";
import { EmailEventType } from "@/lib/shared/jobs/email-suppression";
import { handleEmailWebhook } from "@/lib/shared/jobs/email-webhook";

const WEBHOOK_SECRET = "s".repeat(40);

const message = (overrides: Partial<EmailMessage> = {}): EmailMessage => ({
  to: "ana@example.pt",
  subject: "Novidades",
  text: "texto",
  idempotencyKey: "job-1",
  kind: EmailKind.Marketing,
  tags: { template: EmailTemplate.NewsletterConfirm },
  ...overrides,
});

const envOf = (extra: Record<string, string> = {}) => {
  const values: Record<string, string> = {
    [EmailEnv.Provider]: "http",
    [EmailEnv.HttpEnabled]: "true",
    [EmailEnv.HttpEndpoint]: "https://resend.invalid/emails",
    [EmailEnv.HttpApiKey]: "resend-key",
    [EmailEnv.FromTransactional]: "no-reply@mail.invalid",
    [EmailEnv.FromMarketing]: "news@news.invalid",
    [EmailEnv.MarketingEndpoint]: "https://brevo.invalid/smtp/email",
    [EmailEnv.MarketingApiKey]: "brevo-key",
    [EmailEnv.MarketingWebhookSecret]: WEBHOOK_SECRET,
    ...extra,
  };
  return (name: string) => values[name];
};

const okFetch = (body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status: 201 }));

describe("brevo request", () => {
  it("maps the message to the Brevo format, with its own key and no idempotency header", () => {
    const request = buildBrevoRequest(
      { endpoint: "https://brevo.invalid/x", apiKey: "k", from: "news@news.invalid" },
      message({
        html: "<p>x</p>",
        replyTo: "help@example.pt",
        headers: { "List-Unsubscribe": "<https://x.invalid/u>" },
      }),
    );
    const body = JSON.parse(request.init.body);
    expect(request.init.headers["api-key"]).toBe("k");
    expect(request.init.headers).not.toHaveProperty("Idempotency-Key");
    expect(body.sender.email).toBe("news@news.invalid");
    expect(body.to).toEqual([{ email: "ana@example.pt" }]);
    expect(body.textContent).toBe("texto");
    expect(body.htmlContent).toBe("<p>x</p>");
    expect(body.replyTo).toEqual({ email: "help@example.pt" });
    expect(body.headers).toEqual({ "List-Unsubscribe": "<https://x.invalid/u>" });
  });

  it("returns the message id and classifies failures", async () => {
    const config = { endpoint: "https://brevo.invalid/x", apiKey: "k", from: "n@n.invalid" };
    const sender = createBrevoEmailSender({ ...config, fetchImpl: okFetch({ messageId: "<m1>" }) });
    await expect(sender.send(message())).resolves.toEqual({ providerMessageId: "<m1>" });
    const bad = createBrevoEmailSender({
      ...config,
      fetchImpl: async () => new Response("{}", { status: 400 }),
    });
    await expect(bad.send(message())).rejects.toBeInstanceOf(EmailPermanentError);
    const unauthorized = createBrevoEmailSender({
      ...config,
      fetchImpl: async () => new Response("{}", { status: 401 }),
    });
    await expect(unauthorized.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
  });
});

describe("sender routing by kind", () => {
  it("sends marketing through Brevo and transactional through the HTTP provider", async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      Response.json(url.includes("brevo") ? { messageId: "b-1" } : { id: "r-1" }),
    );
    const sender = createEmailSender({ readEnv: envOf(), isProduction: false, fetchImpl });
    await expect(sender.send(message())).resolves.toEqual({ providerMessageId: "b-1" });
    await expect(sender.send(message({ kind: EmailKind.Transactional }))).resolves.toEqual({
      providerMessageId: "r-1",
    });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      "https://brevo.invalid/smtp/email",
      "https://resend.invalid/emails",
    ]);
  });

  it("never falls back to the transactional provider for marketing", async () => {
    const fetchImpl = vi.fn();
    const missingKey = createEmailSender({
      readEnv: envOf({ [EmailEnv.MarketingApiKey]: "" }),
      isProduction: false,
      fetchImpl,
      reportIssue: () => undefined,
    });
    await expect(missingKey.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
    const plainHttp = createEmailSender({
      readEnv: envOf({ [EmailEnv.MarketingEndpoint]: "http://brevo.invalid/x" }),
      isProduction: false,
      fetchImpl,
      reportIssue: () => undefined,
    });
    await expect(plainHttp.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("brevo webhook", () => {
  const verifier = () => {
    const built = createBrevoWebhookVerifier(envOf());
    if (built === null) throw new Error("verifier missing");
    return built;
  };
  const auth = (token: string) => new Headers({ authorization: `Bearer ${token}` });

  it("needs a long enough secret", () => {
    expect(
      createBrevoWebhookVerifier(envOf({ [EmailEnv.MarketingWebhookSecret]: "short" })),
    ).toBeNull();
    expect(createBrevoWebhookVerifier(() => undefined)).toBeNull();
  });

  it("checks the bearer token", async () => {
    expect(await verifier().verify({ rawBody: "{}", headers: auth(WEBHOOK_SECRET) })).toBe(true);
    expect(await verifier().verify({ rawBody: "{}", headers: auth("x".repeat(40)) })).toBe(false);
    expect(await verifier().verify({ rawBody: "{}", headers: new Headers() })).toBe(false);
  });

  it("maps event names, never suppressing on soft failures", () => {
    const parse = (event: string) =>
      verifier().parse(
        JSON.stringify({ event, email: "ana@example.pt", "message-id": "<m>", ts_epoch: 1000 }),
        new Headers(),
      )?.[0]?.type;
    expect(parse("hard_bounce")).toBe(EmailEventType.HardBounce);
    expect(parse("invalid_email")).toBe(EmailEventType.HardBounce);
    expect(parse("soft_bounce")).toBe(EmailEventType.SoftBounce);
    expect(parse("blocked")).toBe(EmailEventType.SoftBounce);
    expect(parse("spam")).toBe(EmailEventType.Complaint);
    expect(parse("delivered")).toBe(EmailEventType.Delivered);
    expect(parse("opened")).toBe(EmailEventType.Other);
    expect(verifier().parse("{}", new Headers())).toBeNull();
  });

  it("is chosen by ?provider=brevo and rejects a bad token", async () => {
    const rpc = vi.fn();
    const request = (token: string) =>
      new Request("https://site.invalid/api/email/webhook?provider=brevo", {
        method: "POST",
        headers: auth(token),
        body: "{}",
      });
    const deps = {
      readEnv: (name: string) => (name === "IP_HASH_SECRET" ? "h".repeat(40) : envOf()(name)),
      rpc,
      production: false,
    };
    expect((await handleEmailWebhook(request("x".repeat(40)), deps)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
});
