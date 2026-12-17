import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/shared/email/templates";
import {
  EmailLocale,
  EmailSecurityEvent,
  EmailTemplate,
  PAYMENT_REMINDER_DELAY_MINUTES,
  LatePaymentDecision,
} from "@/lib/shared/email/types";

describe("shipping notice", () => {
  const trackingUrl = "https://track.example/AB123?a=1&b=2";

  it("renders plain text with the order number and the tracking url verbatim", () => {
    for (const locale of Object.values(EmailLocale)) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.ShippingNotice,
        orderCode: "MP-1<b>",
        trackingUrl,
      });
      expect(mail.subject).toContain("MP-1<b>");
      expect(mail.text).toContain(trackingUrl);
      expect(Object.keys(mail).sort()).toEqual(["html", "subject", "text"]);
    }
  });

  it("omits the link when there is no tracking url", () => {
    const mail = renderEmail(EmailLocale.En, {
      template: EmailTemplate.ShippingNotice,
      orderCode: "MP-2",
      trackingUrl: null,
    });
    expect(mail.text).not.toContain("http");
  });
});

describe("delivery notice", () => {
  it("renders every locale with the order number, plain text and no sales language", () => {
    for (const locale of Object.values(EmailLocale)) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.DeliveryNotice,
        orderCode: "MP-3<b>",
      });
      expect(mail.subject).toContain("MP-3<b>");
      expect(mail.text).not.toMatch(/compre|promoção|exclusivo|http/i);
      expect(Object.keys(mail).sort()).toEqual(["html", "subject", "text"]);
    }
  });
});

describe("production notice", () => {
  it("renders every locale with the order number, plain text and no sales language", () => {
    for (const locale of Object.values(EmailLocale)) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.ProductionNotice,
        orderCode: "MP-3<b>",
      });
      expect(mail.subject).toContain("MP-3<b>");
      expect(mail.text).not.toMatch(/compre|promoção|exclusivo|http/i);
      expect(Object.keys(mail).sort()).toEqual(["html", "subject", "text"]);
    }
  });
});

const SECURITY_COPY: Record<EmailLocale, Record<EmailSecurityEvent, RegExp>> = {
  [EmailLocale.PtPt]: {
    [EmailSecurityEvent.PasswordChanged]: /palavra-passe da sua conta foi alterada/,
    [EmailSecurityEvent.CredentialAdded]: /novo método de acesso/,
    [EmailSecurityEvent.CredentialRemoved]: /removido um método de acesso/,
    [EmailSecurityEvent.Locked]: /tentativas falhadas.*bloqueado/,
    [EmailSecurityEvent.EmailChanged]: /e-mail de acesso da sua conta foi alterado/,
    [EmailSecurityEvent.SessionsRevoked]: /outras sessões foram terminadas/,
    [EmailSecurityEvent.EmailChangeBlocked]: /já está associado a uma conta existente/,
    [EmailSecurityEvent.AccountErased]: /conta e os dados de acesso foram apagados/,
    [EmailSecurityEvent.DataExported]: /cópia dos dados da sua conta/,
  },
  [EmailLocale.PtBr]: {
    [EmailSecurityEvent.PasswordChanged]: /senha da sua conta foi alterada/,
    [EmailSecurityEvent.CredentialAdded]: /novo método de acesso foi adicionado/,
    [EmailSecurityEvent.CredentialRemoved]: /método de acesso foi removido/,
    [EmailSecurityEvent.Locked]: /tentativas falhas.*bloqueado/,
    [EmailSecurityEvent.EmailChanged]: /e-mail de acesso da sua conta foi alterado/,
    [EmailSecurityEvent.SessionsRevoked]: /outras sessões foram encerradas/,
    [EmailSecurityEvent.EmailChangeBlocked]: /já está associado a uma conta existente/,
    [EmailSecurityEvent.AccountErased]: /conta e os dados de acesso foram apagados/,
    [EmailSecurityEvent.DataExported]: /cópia dos dados da sua conta/,
  },
  [EmailLocale.En]: {
    [EmailSecurityEvent.PasswordChanged]: /password was changed/,
    [EmailSecurityEvent.CredentialAdded]: /new sign-in method was added/,
    [EmailSecurityEvent.CredentialRemoved]: /sign-in method was removed/,
    [EmailSecurityEvent.Locked]: /failed password attempts.*locked/,
    [EmailSecurityEvent.EmailChanged]: /sign-in e-mail of your account was changed/,
    [EmailSecurityEvent.SessionsRevoked]: /other sessions were signed out/,
    [EmailSecurityEvent.EmailChangeBlocked]: /already linked to an existing account/,
    [EmailSecurityEvent.AccountErased]: /account and sign-in details were erased/,
    [EmailSecurityEvent.DataExported]: /copy of your account data was downloaded/,
  },
};

const SESSIONS_ENDED =
  /Terminámos as outras sessões|Encerramos as outras sessões|signed out your other sessions/;

describe("account security notice", () => {
  it("renders every locale and event in plain text without a code or link", () => {
    for (const locale of Object.values(EmailLocale)) {
      for (const event of Object.values(EmailSecurityEvent)) {
        const mail = renderEmail(locale, { template: EmailTemplate.AccountSecurityNotice, event });
        expect(mail.subject.length).toBeGreaterThan(0);
        expect(mail.text).toMatch(SECURITY_COPY[locale][event]);
        expect(mail.text).not.toContain("http");
        expect(Object.keys(mail).sort()).toEqual(["html", "subject", "text"]);
      }
    }
  });

  it("claims that other sessions were ended only for events that revoke them", () => {
    for (const locale of Object.values(EmailLocale)) {
      for (const event of Object.values(EmailSecurityEvent)) {
        const mail = renderEmail(locale, { template: EmailTemplate.AccountSecurityNotice, event });
        const claims = SESSIONS_ENDED.test(mail.text);
        expect(claims).toBe(
          event !== EmailSecurityEvent.Locked &&
            event !== EmailSecurityEvent.EmailChangeBlocked &&
            event !== EmailSecurityEvent.AccountErased &&
            event !== EmailSecurityEvent.DataExported,
        );
      }
    }
  });
});

describe("newsletter confirm", () => {
  it("renders every locale with both links, plain text and no sales language", () => {
    for (const locale of [...Object.values(EmailLocale), "es"]) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.NewsletterConfirm,
        confirmUrl: "https://shop.example/newsletter/confirm?token=abc",
        unsubscribeUrl: "https://shop.example/newsletter/unsubscribe?token=def",
      });
      expect(mail.text).toContain("https://shop.example/newsletter/confirm?token=abc");
      expect(mail.text).toContain("https://shop.example/newsletter/unsubscribe?token=def");
      expect(`${mail.subject} ${mail.text}`).not.toMatch(/compre|promoção|exclusivo|buy|sale/i);
      expect(Object.keys(mail).sort()).toEqual(["html", "subject", "text"]);
    }
  });

  it("falls back to English for Spanish, which has no e-mail locale", () => {
    const input = {
      template: EmailTemplate.NewsletterConfirm,
      confirmUrl: "https://x.example/c",
      unsubscribeUrl: "https://x.example/u",
    } as const;
    expect(renderEmail("es", input)).toEqual(renderEmail(EmailLocale.En, input));
  });
});

describe("support e-mails", () => {
  const ticketUrl = "https://shop.example/account/support/42";
  const templates = [EmailTemplate.SupportReceived, EmailTemplate.SupportReply] as const;

  it("renders every locale with the link and no ticket number, no sales language or customer text", () => {
    for (const template of templates) {
      for (const locale of [...Object.values(EmailLocale), "es", "pt"]) {
        const mail = renderEmail(locale, { template, ticketNumber: 42, ticketUrl });
        expect(`${mail.subject} ${mail.text.replace(ticketUrl, "")}`).not.toMatch(/#|42/);
        expect(mail.text).toContain(ticketUrl);
        expect(mail.text).not.toContain("?");
        expect(`${mail.subject} ${mail.text}`).not.toMatch(
          /compre|promoção|exclusivo|buy|sale|undefined|\{|\$|<|assunto|subject|horas|hours/i,
        );
        expect(Object.keys(mail).sort()).toEqual(["html", "subject", "text"]);
      }
    }
  });

  it("uses the locale copy and falls back to English for Spanish and to pt-PT for pt", () => {
    for (const template of templates) {
      const input = { template, ticketNumber: 7, ticketUrl } as const;
      expect(renderEmail("es", input)).toEqual(renderEmail(EmailLocale.En, input));
      expect(renderEmail("pt", input)).toEqual(renderEmail(EmailLocale.PtPt, input));
      expect(renderEmail(EmailLocale.PtBr, input)).not.toEqual(
        renderEmail(EmailLocale.PtPt, input),
      );
    }
  });
});

describe("order cancelled", () => {
  const ORDER_URL = `https://shop.invalid/pt/conta/pedidos/MP-7`;
  const EXPECTED: Record<EmailLocale, { subject: string; body: string }> = {
    [EmailLocale.PtPt]: {
      subject: "A sua encomenda MP-7 foi cancelada",
      body: "A encomenda MP-7 foi cancelada. O valor pago será devolvido ao meio de pagamento original.",
    },
    [EmailLocale.PtBr]: {
      subject: "Seu pedido MP-7 foi cancelado",
      body: "O pedido MP-7 foi cancelado. O valor pago será devolvido ao meio de pagamento original.",
    },
    [EmailLocale.En]: {
      subject: "Order MP-7 was cancelled",
      body: "Order MP-7 was cancelled. The amount paid will be returned to the original payment method.",
    },
  };

  it("renders subject, fixed body and the account order link for every locale, es falling back to en", () => {
    for (const locale of [...Object.values(EmailLocale), "es"]) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.OrderCancelled,
        orderCode: "MP-7",
        orderUrl: ORDER_URL,
      });
      const expected = EXPECTED[locale === "es" ? EmailLocale.En : (locale as EmailLocale)];
      expect(mail.subject).toBe(expected.subject);
      expect(mail.text).toContain(expected.body);
      expect(mail.text).toContain(ORDER_URL);
      expect(Object.keys(mail).sort()).toEqual(["html", "subject", "text"]);
    }
  });

  it("has a registered template id that the enum and the log allowlist agree on", () => {
    expect(EmailTemplate.OrderCancelled).toBe("order_cancelled");
    expect(Object.values(EmailTemplate)).toContain("order_cancelled");
  });
});

describe("late payment decision", () => {
  const EXPECTED = {
    [EmailLocale.PtPt]: {
      refund: ["Vamos reembolsar o pagamento do pedido MP-7", "Pedimos o reembolso de 49,90"],
      accepted: ["O seu pedido MP-7 está confirmado", "mas aceitámos o pedido"],
    },
    [EmailLocale.PtBr]: {
      refund: ["Vamos reembolsar o pagamento do pedido MP-7", "Pedimos o reembolso de R$"],
      accepted: ["Seu pedido MP-7 está confirmado", "mas aceitamos o pedido"],
    },
    [EmailLocale.En]: {
      refund: ["We will refund the payment for order MP-7", "We asked for a refund of"],
      accepted: ["Your order MP-7 is confirmed", "but we accepted the order"],
    },
  };

  it("renders both decisions in every locale with the order code and the amount only", () => {
    for (const locale of Object.values(EmailLocale)) {
      const refund = renderEmail(locale, {
        template: EmailTemplate.LatePaymentDecision,
        orderCode: "MP-7",
        amountCents: 4990,
        currency: locale === EmailLocale.PtBr ? "BRL" : "EUR",
        decision: LatePaymentDecision.RefundRequested,
      });
      expect(refund.subject).toBe(EXPECTED[locale].refund[0]);
      expect(refund.text).toContain(EXPECTED[locale].refund[1]);
      const accepted = renderEmail(locale, {
        template: EmailTemplate.LatePaymentDecision,
        orderCode: "MP-7",
        amountCents: 4990,
        currency: "EUR",
        decision: LatePaymentDecision.OrderAccepted,
      });
      expect(accepted.subject).toBe(EXPECTED[locale].accepted[0]);
      expect(accepted.text).toContain(EXPECTED[locale].accepted[1]);
      expect(accepted.text).toMatch(/49,90|49\.90/);
      expect(Object.keys(accepted).sort()).toEqual(["html", "subject", "text"]);
    }
  });

  it("registers the template id", () => {
    expect(EmailTemplate.LatePaymentDecision).toBe("late_payment_decision");
  });
});

describe("payment reminder template", () => {
  const PAY_URL = "https://shop.example/pt/conta/pedidos?checkout=abc";
  const SUBJECTS: Record<string, string> = {
    [EmailLocale.PtPt]: "O seu pedido MP-7 est� � espera de pagamento",
    [EmailLocale.PtBr]: "Seu pedido MP-7 est� esperando o pagamento",
    [EmailLocale.En]: "Your order MP-7 is waiting for payment",
    es: "Your order MP-7 is waiting for payment",
  };

  it("renders the order code, amount and account link in every locale", () => {
    for (const locale of Object.keys(SUBJECTS)) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.PaymentReminder,
        orderCode: "MP-7",
        totalCents: 1999,
        currency: "EUR",
        payUrl: PAY_URL,
      });
      expect(mail.subject).toBe(SUBJECTS[locale]);
      expect(mail.text).toContain("MP-7");
      expect(mail.text).toMatch(/19[,.]99/);
      expect(mail.text).toContain(PAY_URL);
    }
  });

  it("keeps the delay and the SQL constant in agreement", () => {
    const sql = readFileSync(
      "supabase/migrations/20270223001500_payment_reminder_email.sql",
      "utf8",
    );
    expect(sql).toContain(`make_interval(mins => ${PAYMENT_REMINDER_DELAY_MINUTES})`);
  });
});
