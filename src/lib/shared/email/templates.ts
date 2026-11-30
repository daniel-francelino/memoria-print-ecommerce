import { EmailLocale, EmailTemplate } from "@/lib/shared/email/types";

export type RenderedEmail = { subject: string; text: string };

type Copy = {
  orderConfirmation: (orderNumber: string, total: string) => RenderedEmail;
  trackingCode: (orderNumber: string, code: string, minutes: number) => RenderedEmail;
  waitlistConfirmation: (confirmUrl: string, forgetUrl: string) => RenderedEmail;
  shippingNotice: (orderNumber: string, trackingUrl: string | null) => RenderedEmail;
};

const lines = (...parts: (string | null)[]) => parts.filter((part) => part !== null).join("\n\n");

const COPY: Record<EmailLocale, Copy> = {
  [EmailLocale.PtPt]: {
    orderConfirmation: (orderNumber, total) => ({
      subject: `Recebemos o seu pedido ${orderNumber}`,
      text: lines(
        `O seu pedido ${orderNumber} está confirmado. Total: ${total}.`,
        "Avisamos quando seguir viagem.",
      ),
    }),
    trackingCode: (orderNumber, code, minutes) => ({
      subject: `O seu código para acompanhar o pedido ${orderNumber}`,
      text: lines(
        `Código: ${code}`,
        `Vale por ${minutes} minutos e só pode ser usado uma vez.`,
        "Se não pediu, ignore esta mensagem.",
      ),
    }),
    waitlistConfirmation: (confirmUrl, forgetUrl) => ({
      subject: "Confirme o seu e-mail",
      text: lines(
        `Para entrar na lista de espera, confirme aqui: ${confirmUrl}`,
        `Quer sair? Apague os seus dados aqui: ${forgetUrl}`,
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl) => ({
      subject: `O seu pedido ${orderNumber} seguiu viagem`,
      text: lines(
        `O pedido ${orderNumber} já está a caminho.`,
        trackingUrl ? `Acompanhe aqui: ${trackingUrl}` : null,
      ),
    }),
  },
  [EmailLocale.PtBr]: {
    orderConfirmation: (orderNumber, total) => ({
      subject: `Recebemos o seu pedido ${orderNumber}`,
      text: lines(
        `O seu pedido ${orderNumber} está confirmado. Total: ${total}.`,
        "Avisamos quando ele seguir viagem.",
      ),
    }),
    trackingCode: (orderNumber, code, minutes) => ({
      subject: `Seu código para acompanhar o pedido ${orderNumber}`,
      text: lines(
        `Código: ${code}`,
        `Vale por ${minutes} minutos e só pode ser usado uma vez.`,
        "Se não foi você, ignore esta mensagem.",
      ),
    }),
    waitlistConfirmation: (confirmUrl, forgetUrl) => ({
      subject: "Confirme o seu e-mail",
      text: lines(
        `Para entrar na lista de espera, confirme aqui: ${confirmUrl}`,
        `Quer sair? Apague seus dados aqui: ${forgetUrl}`,
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl) => ({
      subject: `Seu pedido ${orderNumber} seguiu viagem`,
      text: lines(
        `O pedido ${orderNumber} já está a caminho.`,
        trackingUrl ? `Acompanhe aqui: ${trackingUrl}` : null,
      ),
    }),
  },
  [EmailLocale.En]: {
    orderConfirmation: (orderNumber, total) => ({
      subject: `We received your order ${orderNumber}`,
      text: lines(
        `Your order ${orderNumber} is confirmed. Total: ${total}.`,
        "We will let you know when it ships.",
      ),
    }),
    trackingCode: (orderNumber, code, minutes) => ({
      subject: `Your code to follow order ${orderNumber}`,
      text: lines(
        `Code: ${code}`,
        `It is valid for ${minutes} minutes and works once.`,
        "If you did not ask for it, ignore this message.",
      ),
    }),
    waitlistConfirmation: (confirmUrl, forgetUrl) => ({
      subject: "Confirm your e-mail",
      text: lines(
        `To join the waitlist, confirm here: ${confirmUrl}`,
        `Want out? Delete your data here: ${forgetUrl}`,
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl) => ({
      subject: `Your order ${orderNumber} has shipped`,
      text: lines(
        `Order ${orderNumber} is on its way.`,
        trackingUrl ? `Follow it here: ${trackingUrl}` : null,
      ),
    }),
  },
};

const PORTUGUESE = "pt";

export const WAITLIST_CONFIRM_PATH = "/shop/waitlist/confirm";
export const WAITLIST_FORGET_PATH = "/shop/waitlist/forget";

export const resolveEmailLocale = (locale: string): EmailLocale =>
  locale === PORTUGUESE
    ? EmailLocale.PtPt
    : (Object.values(EmailLocale).find((known) => known === locale) ?? EmailLocale.En);

export const formatEmailMoney = (cents: number, currency: string, locale: EmailLocale) =>
  new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);

export type TemplateInput =
  | {
      template: typeof EmailTemplate.OrderConfirmation;
      orderNumber: string;
      totalCents: number;
      currency: string;
    }
  | {
      template: typeof EmailTemplate.TrackingCode;
      orderNumber: string;
      code: string;
      minutes: number;
    }
  | {
      template: typeof EmailTemplate.WaitlistConfirmation;
      confirmUrl: string;
      forgetUrl: string;
    }
  | {
      template: typeof EmailTemplate.ShippingNotice;
      orderNumber: string;
      trackingUrl: string | null;
    };

export const renderEmail = (rawLocale: string, input: TemplateInput): RenderedEmail => {
  const locale = resolveEmailLocale(rawLocale);
  const copy = COPY[locale];
  switch (input.template) {
    case EmailTemplate.OrderConfirmation:
      return copy.orderConfirmation(
        input.orderNumber,
        formatEmailMoney(input.totalCents, input.currency, locale),
      );
    case EmailTemplate.TrackingCode:
      return copy.trackingCode(input.orderNumber, input.code, input.minutes);
    case EmailTemplate.WaitlistConfirmation:
      return copy.waitlistConfirmation(input.confirmUrl, input.forgetUrl);
    case EmailTemplate.ShippingNotice:
      return copy.shippingNotice(input.orderNumber, input.trackingUrl);
  }
};
