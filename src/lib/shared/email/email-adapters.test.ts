import { describe, expect, it, vi } from "vitest";
import { EmailConfigIssue, maskEmailDomain } from "@/lib/shared/email/config";
import { resolveEmailSender } from "@/lib/shared/email/factory";
import { buildListUnsubscribeHeaders, sanitizeEmailHeaders } from "@/lib/shared/email/headers";
import {
  buildHttpEmailRequest,
  classifyHttpStatus,
  createHttpEmailSender,
  HTTP_IDEMPOTENCY_HEADER,
} from "@/lib/shared/email/http-sender";
import { createLogEmailSender } from "@/lib/shared/email/log-sender";
import {
  EmailKind,
  EmailNotConfiguredError,
  EmailPermanentError,
  EmailProviderConfigError,
  EmailRetryableError,
  EmailTemplate,
  type EmailMessage,
} from "@/lib/shared/email/types";

const CR = String.fromCharCode(13);
const LF = String.fromCharCode(10);
const RECIPIENT = "ana.silva@example.pt";
const SUBJECT = "Assunto privado";
const BODY = "O seu código é 123456";

const message = (overrides: Partial<EmailMessage> = {}): EmailMessage => ({
  to: RECIPIENT,
  subject: SUBJECT,
  text: BODY,
  idempotencyKey: "job-1",
  kind: EmailKind.Transactional,
  tags: { template: EmailTemplate.AccountCode },
  ...overrides,
});

const httpEnv: Record<string, string> = {
  EMAIL_PROVIDER: "http",
  EMAIL_HTTP_ENABLED: "true",
  EMAIL_HTTP_ENDPOINT: "https://mail.invalid/send",
  EMAIL_HTTP_API_KEY: "key-1",
  EMAIL_FROM_TRANSACTIONAL: "no-reply@mail.invalid",
};

const sendOf = (env: Record<string, string>, options: { isProduction?: boolean } = {}) => {
  const issues: string[] = [];
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: "msg-1" })));
  const sender = resolveEmailSender({
    readEnv: (name) => env[name],
    isProduction: options.isProduction ?? false,
    fetchImpl,
    logWriter: () => undefined,
    reportIssue: (issue) => issues.push(issue),
  });
  return { sender, issues, fetchImpl };
};

describe("email provider factory", () => {
  it("defaults to not configured when EMAIL_PROVIDER is missing or none", async () => {
    for (const env of [{}, { EMAIL_PROVIDER: "none" }, { EMAIL_PROVIDER: " " }]) {
      const { sender, issues } = sendOf(env);
      await expect(sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
      expect(issues).toEqual([]);
    }
  });

  it("fails closed on an unknown provider", async () => {
    const { sender, issues } = sendOf({ EMAIL_PROVIDER: "smtp" });
    await expect(sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
    expect(issues).toEqual([EmailConfigIssue.UnknownProvider]);
  });

  it("selects the log sender only in development", async () => {
    const lines: unknown[][] = [];
    const sender = resolveEmailSender({
      readEnv: (name) => ({ EMAIL_PROVIDER: "log" })[name],
      isProduction: false,
      logWriter: (...details) => lines.push(details),
    });
    await expect(sender.send(message())).resolves.toEqual({ providerMessageId: null });
    expect(lines).toHaveLength(1);
  });

  it("refuses the log sender when APP_ENV is live or production", async () => {
    for (const appEnv of ["live", "production", "LIVE"]) {
      const { sender, issues } = sendOf({ EMAIL_PROVIDER: "log", APP_ENV: appEnv });
      await expect(sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
      expect(issues).toEqual([EmailConfigIssue.LogRefused]);
    }
  });

  it("refuses the log sender in a production build whatever APP_ENV says", async () => {
    for (const env of [{}, { APP_ENV: "test" }]) {
      const { sender, issues } = sendOf({ EMAIL_PROVIDER: "log", ...env }, { isProduction: true });
      await expect(sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
      expect(issues).toEqual([EmailConfigIssue.LogRefused]);
    }
  });

  it("does not send over http unless every setting and the explicit switch are present", async () => {
    const missing: Array<[string, string]> = [
      ["EMAIL_HTTP_ENABLED", EmailConfigIssue.HttpDisabled],
      ["EMAIL_HTTP_ENDPOINT", EmailConfigIssue.HttpIncomplete],
      ["EMAIL_HTTP_API_KEY", EmailConfigIssue.HttpIncomplete],
      ["EMAIL_FROM_TRANSACTIONAL", EmailConfigIssue.HttpIncomplete],
    ];
    for (const [name, issue] of missing) {
      const env = { ...httpEnv };
      delete env[name];
      const { sender, issues, fetchImpl } = sendOf(env);
      await expect(sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
      expect(issues).toEqual([issue]);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("rejects a non-https or credentialed endpoint", async () => {
    for (const endpoint of ["http://mail.invalid/send", "https://u:p@mail.invalid/send", "nope"]) {
      const { sender, issues, fetchImpl } = sendOf({ ...httpEnv, EMAIL_HTTP_ENDPOINT: endpoint });
      await expect(sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
      expect(issues).toEqual([EmailConfigIssue.HttpEndpointInvalid]);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("requires a recognized APP_ENV for http in a production build", async () => {
    const blocked = sendOf(httpEnv, { isProduction: true });
    await expect(blocked.sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
    expect(blocked.issues).toEqual([EmailConfigIssue.HttpEnvRequired]);
    const ok = sendOf({ ...httpEnv, APP_ENV: "live" }, { isProduction: true });
    await expect(ok.sender.send(message())).resolves.toEqual({ providerMessageId: "msg-1" });
  });

  it("does not send marketing without a marketing from-address", async () => {
    const { sender, fetchImpl } = sendOf(httpEnv);
    await expect(sender.send(message({ kind: EmailKind.Marketing }))).rejects.toBeInstanceOf(
      EmailNotConfiguredError,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("log sender", () => {
  it("writes template, kind and masked domain only", async () => {
    const lines: unknown[][] = [];
    const sender = createLogEmailSender((...details) => lines.push(details));
    await sender.send(
      message({ html: "<p>x</p>", replyTo: "help@example.pt", headers: { "X-A": "b" } }),
    );
    const written = JSON.stringify(lines);
    expect(written).toContain(EmailTemplate.AccountCode);
    expect(written).toContain(maskEmailDomain(RECIPIENT));
    for (const secret of [
      "ana",
      "silva",
      "example.pt",
      SUBJECT,
      BODY,
      "123456",
      "job-1",
      "help@",
    ]) {
      expect(written).not.toContain(secret);
    }
  });

  it("ignores an arbitrary template tag", async () => {
    const lines: unknown[][] = [];
    const sender = createLogEmailSender((...details) => lines.push(details));
    await sender.send(message({ tags: { template: "ana@example.pt" } }));
    expect(JSON.stringify(lines)).not.toContain("ana@");
  });
});

describe("http request builder and sender", () => {
  const config = {
    endpoint: "https://mail.invalid/send",
    apiKey: "key-1",
    from: { transactional: "no-reply@mail.invalid", marketing: "news@news.invalid" },
    replyTo: "support@mail.invalid",
  };

  it("builds the request with idempotency key, from per kind, html, reply-to and tags", () => {
    const request = buildHttpEmailRequest(
      config,
      message({
        html: "<p>hi</p>",
        headers: { "List-Unsubscribe": "<https://x.invalid/u>", From: "evil@x.invalid" },
      }),
    );
    expect(request.init.headers[HTTP_IDEMPOTENCY_HEADER]).toBe("job-1");
    expect(request.init.redirect).toBe("error");
    const body = JSON.parse(request.init.body);
    expect(body.from).toBe("Memoria Print <no-reply@mail.invalid>");
    expect(body.reply_to).toBe("support@mail.invalid");
    expect(body.html).toBe("<p>hi</p>");
    expect(body.tags).toEqual([{ name: "template", value: EmailTemplate.AccountCode }]);
    expect(body.headers).toEqual({ "List-Unsubscribe": "<https://x.invalid/u>" });
    const marketing = buildHttpEmailRequest(config, message({ kind: EmailKind.Marketing }));
    expect(JSON.parse(marketing.init.body).from).toBe("Memoria Print <news@news.invalid>");
  });

  it("classifies recipient or payload rejections (400, 413) as permanent", () => {
    for (const status of [400, 413]) {
      expect(classifyHttpStatus(status)).toBeInstanceOf(EmailPermanentError);
      expect(classifyHttpStatus(status)).not.toBeInstanceOf(EmailNotConfiguredError);
    }
  });

  it("classifies account and configuration errors (401, 402, 403, 404, 405, 410, 422) as deferred, never permanent", () => {
    for (const status of [401, 402, 403, 404, 405, 410, 422]) {
      const error = classifyHttpStatus(status);
      expect(error).toBeInstanceOf(EmailProviderConfigError);
      expect(error).toBeInstanceOf(EmailNotConfiguredError);
      expect(error).not.toBeInstanceOf(EmailPermanentError);
    }
  });

  it("classifies 408, 425, 429 and 5xx as retryable", () => {
    for (const status of [408, 425, 429, 500, 502, 503, 504]) {
      expect(classifyHttpStatus(status)).toBeInstanceOf(EmailRetryableError);
    }
  });

  it("rejects control characters in subject, to and reply-to as a permanent payload error", () => {
    for (const bad of [
      message({ subject: "Hi" + CR + LF + "Bcc: x@evil.invalid" }),
      message({ to: "a@b.invalid" + LF + "Bcc: x@evil.invalid" }),
      message({ replyTo: "a@b.invalid" + CR + LF + "X: 1" }),
      message({ subject: "" }),
    ]) {
      expect(() => buildHttpEmailRequest(config, bad)).toThrow(EmailPermanentError);
    }
  });

  it("defers instead of dropping the mail when a configured address has control characters", () => {
    const badFrom = {
      ...config,
      from: { ...config.from, transactional: "a@b.invalid" + CR + LF + "X: 1" },
    };
    expect(() => buildHttpEmailRequest(badFrom, message())).toThrow(EmailProviderConfigError);
    const badReply = { ...config, replyTo: "a@b.invalid" + CR + LF + "X: 1" };
    expect(() => buildHttpEmailRequest(badReply, message())).toThrow(EmailProviderConfigError);
  });

  it("refuses an environment address with control characters in the factory", async () => {
    const { sender, issues, fetchImpl } = sendOf({
      ...httpEnv,
      EMAIL_REPLY_TO: "a@b.invalid" + CR + LF + "X: 1",
    });
    await expect(sender.send(message())).rejects.toBeInstanceOf(EmailNotConfiguredError);
    expect(issues).toEqual([EmailConfigIssue.HttpAddressInvalid]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("throws typed errors without echoing the response body", async () => {
    const fetchImpl = vi.fn(async () => new Response(`bad ${RECIPIENT}`, { status: 400 }));
    const sender = createHttpEmailSender({
      ...config,
      fetchImpl,
    });
    const error = await sender.send(message()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmailPermanentError);
    expect(String((error as Error).message) + (error as EmailPermanentError).reason).not.toContain(
      RECIPIENT,
    );
  });

  it("treats a network failure as retryable and accepts a response without an id", async () => {
    const down = createHttpEmailSender({
      ...config,
      fetchImpl: async () => {
        throw new TypeError("fetch failed");
      },
    });
    await expect(down.send(message())).rejects.toBeInstanceOf(EmailRetryableError);
    const noId = createHttpEmailSender({
      ...config,
      fetchImpl: async () => new Response("{}"),
    });
    await expect(noId.send(message())).resolves.toEqual({ providerMessageId: null });
  });
});

describe("list-unsubscribe headers", () => {
  it("builds one-click headers only for an https url", () => {
    expect(
      buildListUnsubscribeHeaders({ httpsUrl: "https://shop.example/u?t=1", oneClick: true }),
    ).toEqual({
      "List-Unsubscribe": "<https://shop.example/u?t=1>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(
      buildListUnsubscribeHeaders({ httpsUrl: "http://shop.example/u", oneClick: true }),
    ).toEqual({});
  });

  it("adds mailto and omits the post header without a url or one-click", () => {
    expect(
      buildListUnsubscribeHeaders({ mailto: "mailto:u@shop.example", oneClick: true }),
    ).toEqual({
      "List-Unsubscribe": "<mailto:u@shop.example>",
    });
    expect(buildListUnsubscribeHeaders({ httpsUrl: "https://shop.example/u" })).toEqual({
      "List-Unsubscribe": "<https://shop.example/u>",
    });
  });

  it("rejects header injection and reserved names", () => {
    expect(buildListUnsubscribeHeaders({ httpsUrl: "https://a.example/u>\r\nBcc: x" })).toEqual({});
    expect(
      sanitizeEmailHeaders({
        "X-Ok": "1",
        "X-Bad": "a\r\nBcc: x@y.z",
        "bad name": "1",
        To: "x@y.z",
        "Message-ID": "<1@y>",
      }),
    ).toEqual({ "X-Ok": "1" });
  });
});
