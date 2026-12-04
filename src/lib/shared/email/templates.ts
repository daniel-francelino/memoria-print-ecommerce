import {
  EmailAccountCodePurpose,
  EmailLocale,
  EmailSecurityEvent,
  EmailTemplate,
} from "@/lib/shared/email/types";

export type RenderedEmail = { subject: string; text: string };

type Copy = {
  orderConfirmation: (orderNumber: string, total: string) => RenderedEmail;
  trackingCode: (orderNumber: string, code: string, minutes: number) => RenderedEmail;
  accountCode: (code: string, minutes: number, purpose?: EmailAccountCodePurpose) => RenderedEmail;
  accountSecurityNotice: (event: EmailSecurityEvent) => RenderedEmail;
  waitlistConfirmation: (confirmUrl: string, forgetUrl: string) => RenderedEmail;
  newsletterConfirm: (confirmUrl: string, unsubscribeUrl: string) => RenderedEmail;
  supportReceived: (ticketNumber: number, ticketUrl: string) => RenderedEmail;
  supportReply: (ticketNumber: number, ticketUrl: string) => RenderedEmail;
  shippingNotice: (
    orderNumber: string,
    trackingUrl: string | null,
    trackingCode: string | null,
  ) => RenderedEmail;
  deliveryNotice: (orderNumber: string) => RenderedEmail;
  orderCancelled: (orderNumber: string, orderUrl: string) => RenderedEmail;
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
    accountCode: (code, minutes, purpose) => ({
      subject: "O seu código de acesso",
      text: lines(
        `Código: ${code}`,
        purpose === EmailAccountCodePurpose.LinkGoogle
          ? "Este código serve para ligar uma conta Google à sua conta."
          : purpose === EmailAccountCodePurpose.ChangeEmail
            ? "Este código serve para confirmar o novo e-mail da sua conta."
            : null,
        `Vale por ${minutes} minutos e só pode ser usado uma vez.`,
        "Se não pediu, ignore esta mensagem.",
      ),
    }),
    accountSecurityNotice: (event) => ({
      subject: "Alteração de segurança na sua conta",
      text: lines(
        {
          [EmailSecurityEvent.PasswordChanged]: "A palavra-passe da sua conta foi alterada.",
          [EmailSecurityEvent.CredentialAdded]:
            "Foi adicionado um novo método de acesso à sua conta.",
          [EmailSecurityEvent.CredentialRemoved]: "Foi removido um método de acesso da sua conta.",
          [EmailSecurityEvent.Locked]:
            "Houve várias tentativas falhadas com a palavra-passe e esse método ficou bloqueado por algum tempo.",
          [EmailSecurityEvent.EmailChanged]: "O e-mail de acesso da sua conta foi alterado.",
          [EmailSecurityEvent.SessionsRevoked]: "As outras sessões foram terminadas.",
          [EmailSecurityEvent.EmailChangeBlocked]:
            "Alguém pediu para usar este e-mail numa conta, mas ele já está associado a uma conta existente. Não foi feita nenhuma alteração.",
          [EmailSecurityEvent.AccountErased]:
            "A sua conta e os dados de acesso foram apagados. As encomendas feitas mantêm-se para efeitos legais. Se não foi você, contacte-nos.",
          [EmailSecurityEvent.DataExported]: "Foi descarregada uma cópia dos dados da sua conta.",
        }[event],
        event === EmailSecurityEvent.Locked
          ? "Se não foi você, pode entrar com um código por e-mail e alterar a palavra-passe."
          : event === EmailSecurityEvent.DataExported
            ? "Se não foi você, entre com um código por e-mail, termine as outras sessões e altere o acesso."
            : event === EmailSecurityEvent.EmailChangeBlocked ||
                event === EmailSecurityEvent.AccountErased
              ? null
              : "Terminámos as outras sessões abertas. Se não foi você, entre com um código por e-mail e altere o acesso.",
      ),
    }),
    waitlistConfirmation: (confirmUrl, forgetUrl) => ({
      subject: "Confirme o seu e-mail",
      text: lines(
        `Para entrar na lista de espera, confirme aqui: ${confirmUrl}`,
        `Quer sair? Apague os seus dados aqui: ${forgetUrl}`,
      ),
    }),
    newsletterConfirm: (confirmUrl, unsubscribeUrl) => ({
      subject: "Confirme a sua subscrição",
      text: lines(
        `Para receber novidades da Memoria Print por e-mail, confirme a sua subscrição aqui: ${confirmUrl}`,
        "Se não foi você, ignore esta mensagem: sem confirmação, o seu e-mail não fica na lista e será apagado.",
        `Não quer receber? Apague o seu e-mail aqui: ${unsubscribeUrl}`,
      ),
    }),
    supportReceived: (ticketNumber, ticketUrl) => ({
      subject: `Recebemos o seu pedido de apoio #${ticketNumber}`,
      text: lines(
        `Recebemos o seu pedido de apoio #${ticketNumber}. Já está nas mãos da nossa equipa.`,
        `Pode acompanhá-lo na sua conta: ${ticketUrl}`,
        "Para ver o pedido, entre na sua conta.",
      ),
    }),
    supportReply: (ticketNumber, ticketUrl) => ({
      subject: `A nossa equipa respondeu ao seu pedido #${ticketNumber}`,
      text: lines(
        `A nossa equipa respondeu ao seu pedido de apoio #${ticketNumber}.`,
        `Leia a resposta na sua conta: ${ticketUrl}`,
        "Para ver a resposta, entre na sua conta.",
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl, trackingCode) => ({
      subject: `O seu pedido ${orderNumber} seguiu viagem`,
      text: lines(
        `O pedido ${orderNumber} já está a caminho.`,
        trackingCode ? `Código de rastreio: ${trackingCode}` : null,
        trackingUrl ? `Acompanhe aqui: ${trackingUrl}` : null,
      ),
    }),
    deliveryNotice: (orderNumber) => ({
      subject: `O seu pedido ${orderNumber} chegou`,
      text: lines(
        `O pedido ${orderNumber} foi entregue.`,
        "Esperamos que esta memória encontre o seu lugar aí em casa.",
      ),
    }),
    orderCancelled: (orderNumber, orderUrl) => ({
      subject: `A sua encomenda ${orderNumber} foi cancelada`,
      text: lines(
        `A encomenda ${orderNumber} foi cancelada. O valor pago será devolvido ao meio de pagamento original.`,
        `Veja a encomenda na sua conta: ${orderUrl}`,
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
    accountCode: (code, minutes, purpose) => ({
      subject: "Seu código de acesso",
      text: lines(
        `Código: ${code}`,
        purpose === EmailAccountCodePurpose.LinkGoogle
          ? "Este código serve para ligar uma conta Google à sua conta."
          : purpose === EmailAccountCodePurpose.ChangeEmail
            ? "Este código serve para confirmar o novo e-mail da sua conta."
            : null,
        `Vale por ${minutes} minutos e só pode ser usado uma vez.`,
        "Se não foi você, ignore esta mensagem.",
      ),
    }),
    accountSecurityNotice: (event) => ({
      subject: "Alteração de segurança na sua conta",
      text: lines(
        {
          [EmailSecurityEvent.PasswordChanged]: "A senha da sua conta foi alterada.",
          [EmailSecurityEvent.CredentialAdded]:
            "Um novo método de acesso foi adicionado à sua conta.",
          [EmailSecurityEvent.CredentialRemoved]: "Um método de acesso foi removido da sua conta.",
          [EmailSecurityEvent.Locked]:
            "Houve várias tentativas falhas com a senha e esse método ficou bloqueado por um tempo.",
          [EmailSecurityEvent.EmailChanged]: "O e-mail de acesso da sua conta foi alterado.",
          [EmailSecurityEvent.SessionsRevoked]: "As outras sessões foram encerradas.",
          [EmailSecurityEvent.EmailChangeBlocked]:
            "Alguém pediu para usar este e-mail em uma conta, mas ele já está associado a uma conta existente. Nenhuma alteração foi feita.",
          [EmailSecurityEvent.AccountErased]:
            "Sua conta e os dados de acesso foram apagados. Os pedidos feitos continuam guardados para fins legais. Se não foi você, fale com a gente.",
          [EmailSecurityEvent.DataExported]: "Uma cópia dos dados da sua conta foi baixada.",
        }[event],
        event === EmailSecurityEvent.Locked
          ? "Se não foi você, entre com um código por e-mail e altere a senha."
          : event === EmailSecurityEvent.DataExported
            ? "Se não foi você, entre com um código por e-mail, encerre as outras sessões e altere o acesso."
            : event === EmailSecurityEvent.EmailChangeBlocked ||
                event === EmailSecurityEvent.AccountErased
              ? null
              : "Encerramos as outras sessões abertas. Se não foi você, entre com um código por e-mail e altere o acesso.",
      ),
    }),
    waitlistConfirmation: (confirmUrl, forgetUrl) => ({
      subject: "Confirme o seu e-mail",
      text: lines(
        `Para entrar na lista de espera, confirme aqui: ${confirmUrl}`,
        `Quer sair? Apague seus dados aqui: ${forgetUrl}`,
      ),
    }),
    newsletterConfirm: (confirmUrl, unsubscribeUrl) => ({
      subject: "Confirme a sua inscrição",
      text: lines(
        `Para receber novidades da Memoria Print por e-mail, confirme a sua inscrição aqui: ${confirmUrl}`,
        "Se não foi você, ignore esta mensagem: sem confirmação, seu e-mail não fica na lista e será apagado.",
        `Não quer receber? Apague seu e-mail aqui: ${unsubscribeUrl}`,
      ),
    }),
    supportReceived: (ticketNumber, ticketUrl) => ({
      subject: `Recebemos o seu pedido de ajuda #${ticketNumber}`,
      text: lines(
        `Recebemos o seu pedido de ajuda #${ticketNumber}. Ele já está com a nossa equipe.`,
        `Você pode acompanhar na sua conta: ${ticketUrl}`,
        "Para ver o pedido, entre na sua conta.",
      ),
    }),
    supportReply: (ticketNumber, ticketUrl) => ({
      subject: `A nossa equipe respondeu ao seu pedido #${ticketNumber}`,
      text: lines(
        `A nossa equipe respondeu ao seu pedido de ajuda #${ticketNumber}.`,
        `Leia a resposta na sua conta: ${ticketUrl}`,
        "Para ver a resposta, entre na sua conta.",
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl, trackingCode) => ({
      subject: `Seu pedido ${orderNumber} seguiu viagem`,
      text: lines(
        `O pedido ${orderNumber} já está a caminho.`,
        trackingCode ? `Código de rastreio: ${trackingCode}` : null,
        trackingUrl ? `Acompanhe aqui: ${trackingUrl}` : null,
      ),
    }),
    deliveryNotice: (orderNumber) => ({
      subject: `Seu pedido ${orderNumber} chegou`,
      text: lines(
        `O pedido ${orderNumber} foi entregue.`,
        "Esperamos que essa memória encontre o lugar dela na sua casa.",
      ),
    }),
    orderCancelled: (orderNumber, orderUrl) => ({
      subject: `Seu pedido ${orderNumber} foi cancelado`,
      text: lines(
        `O pedido ${orderNumber} foi cancelado. O valor pago será devolvido ao meio de pagamento original.`,
        `Veja o pedido na sua conta: ${orderUrl}`,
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
    accountCode: (code, minutes, purpose) => ({
      subject: "Your sign-in code",
      text: lines(
        `Code: ${code}`,
        purpose === EmailAccountCodePurpose.LinkGoogle
          ? "This code is used to link a Google account to your account."
          : purpose === EmailAccountCodePurpose.ChangeEmail
            ? "This code is used to confirm the new e-mail of your account."
            : null,
        `It is valid for ${minutes} minutes and works once.`,
        "If you did not ask for it, ignore this message.",
      ),
    }),
    accountSecurityNotice: (event) => ({
      subject: "Security change on your account",
      text: lines(
        {
          [EmailSecurityEvent.PasswordChanged]: "Your account password was changed.",
          [EmailSecurityEvent.CredentialAdded]: "A new sign-in method was added to your account.",
          [EmailSecurityEvent.CredentialRemoved]: "A sign-in method was removed from your account.",
          [EmailSecurityEvent.Locked]:
            "There were several failed password attempts and that method is locked for a while.",
          [EmailSecurityEvent.EmailChanged]: "The sign-in e-mail of your account was changed.",
          [EmailSecurityEvent.SessionsRevoked]: "Your other sessions were signed out.",
          [EmailSecurityEvent.EmailChangeBlocked]:
            "Someone asked to use this e-mail on an account, but it is already linked to an existing account. Nothing was changed.",
          [EmailSecurityEvent.AccountErased]:
            "Your account and sign-in details were erased. Orders already placed are kept for legal reasons. If this was not you, please contact us.",
          [EmailSecurityEvent.DataExported]: "A copy of your account data was downloaded.",
        }[event],
        event === EmailSecurityEvent.Locked
          ? "If this was not you, you can still sign in with an e-mail code and change your password."
          : event === EmailSecurityEvent.DataExported
            ? "If this was not you, sign in with an e-mail code, end your other sessions and change your access."
            : event === EmailSecurityEvent.EmailChangeBlocked ||
                event === EmailSecurityEvent.AccountErased
              ? null
              : "We signed out your other sessions. If this was not you, sign in with an e-mail code and change your access.",
      ),
    }),
    waitlistConfirmation: (confirmUrl, forgetUrl) => ({
      subject: "Confirm your e-mail",
      text: lines(
        `To join the waitlist, confirm here: ${confirmUrl}`,
        `Want out? Delete your data here: ${forgetUrl}`,
      ),
    }),
    newsletterConfirm: (confirmUrl, unsubscribeUrl) => ({
      subject: "Confirm your subscription",
      text: lines(
        `To receive news from Memoria Print by email, confirm your subscription here: ${confirmUrl}`,
        "If this was not you, ignore this message: without confirmation your email is not added to the list and will be deleted.",
        `Do not want it? Delete your email here: ${unsubscribeUrl}`,
      ),
    }),
    supportReceived: (ticketNumber, ticketUrl) => ({
      subject: `We received your support request #${ticketNumber}`,
      text: lines(
        `We received your support request #${ticketNumber}. It is now with our team.`,
        `You can follow it in your account: ${ticketUrl}`,
        "To view the request, sign in to your account.",
      ),
    }),
    supportReply: (ticketNumber, ticketUrl) => ({
      subject: `Our team replied to your request #${ticketNumber}`,
      text: lines(
        `Our team replied to your support request #${ticketNumber}.`,
        `Read the reply in your account: ${ticketUrl}`,
        "To view the reply, sign in to your account.",
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl, trackingCode) => ({
      subject: `Your order ${orderNumber} has shipped`,
      text: lines(
        `Order ${orderNumber} is on its way.`,
        trackingCode ? `Tracking code: ${trackingCode}` : null,
        trackingUrl ? `Follow it here: ${trackingUrl}` : null,
      ),
    }),
    deliveryNotice: (orderNumber) => ({
      subject: `Your order ${orderNumber} has arrived`,
      text: lines(
        `Order ${orderNumber} was delivered.`,
        "We hope this memory finds its place in your home.",
      ),
    }),
    orderCancelled: (orderNumber, orderUrl) => ({
      subject: `Order ${orderNumber} was cancelled`,
      text: lines(
        `Order ${orderNumber} was cancelled. The amount paid will be returned to the original payment method.`,
        `See the order in your account: ${orderUrl}`,
      ),
    }),
  },
};

const PORTUGUESE = "pt";

export const WAITLIST_CONFIRM_PATH = "/shop/waitlist/confirm";
export const WAITLIST_FORGET_PATH = "/shop/waitlist/forget";
export const NEWSLETTER_CONFIRM_PATH = "/newsletter/confirm";
export const NEWSLETTER_UNSUBSCRIBE_PATH = "/newsletter/unsubscribe";
export const SUPPORT_TICKET_PATH = "/account/support";
export const ORDER_PAGE_PATH = "/account/orders";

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
      template: typeof EmailTemplate.AccountCode;
      code: string;
      minutes: number;
      purpose?: EmailAccountCodePurpose | undefined;
    }
  | {
      template: typeof EmailTemplate.AccountSecurityNotice;
      event: EmailSecurityEvent;
    }
  | {
      template: typeof EmailTemplate.WaitlistConfirmation;
      confirmUrl: string;
      forgetUrl: string;
    }
  | {
      template: typeof EmailTemplate.NewsletterConfirm;
      confirmUrl: string;
      unsubscribeUrl: string;
    }
  | {
      template: typeof EmailTemplate.SupportReceived | typeof EmailTemplate.SupportReply;
      ticketNumber: number;
      ticketUrl: string;
    }
  | {
      template: typeof EmailTemplate.ShippingNotice;
      orderNumber: string;
      trackingUrl: string | null;
      trackingCode?: string | null;
    }
  | {
      template: typeof EmailTemplate.DeliveryNotice;
      orderNumber: string;
    }
  | {
      template: typeof EmailTemplate.OrderCancelled;
      orderNumber: string;
      orderUrl: string;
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
    case EmailTemplate.AccountCode:
      return copy.accountCode(input.code, input.minutes, input.purpose);
    case EmailTemplate.AccountSecurityNotice:
      return copy.accountSecurityNotice(input.event);
    case EmailTemplate.WaitlistConfirmation:
      return copy.waitlistConfirmation(input.confirmUrl, input.forgetUrl);
    case EmailTemplate.NewsletterConfirm:
      return copy.newsletterConfirm(input.confirmUrl, input.unsubscribeUrl);
    case EmailTemplate.SupportReceived:
      return copy.supportReceived(input.ticketNumber, input.ticketUrl);
    case EmailTemplate.SupportReply:
      return copy.supportReply(input.ticketNumber, input.ticketUrl);
    case EmailTemplate.ShippingNotice:
      return copy.shippingNotice(input.orderNumber, input.trackingUrl, input.trackingCode ?? null);
    case EmailTemplate.DeliveryNotice:
      return copy.deliveryNotice(input.orderNumber);
    case EmailTemplate.OrderCancelled:
      return copy.orderCancelled(input.orderNumber, input.orderUrl);
  }
};
