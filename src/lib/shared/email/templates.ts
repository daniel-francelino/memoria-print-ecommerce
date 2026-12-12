import { renderBlocksHtml, renderBlocksText, type Block } from "@/lib/shared/email/blocks";
import { EmailFooterKind, EmailTone, emailLayout } from "@/lib/shared/email/layout";
import {
  EmailAccountCodePurpose,
  EmailLocale,
  EmailSecurityEvent,
  EmailTemplate,
} from "@/lib/shared/email/types";

export type RenderedEmail = { subject: string; text: string; html: string };

type Content = { subject: string; preheader: string; blocks: Block[] };

type Copy = {
  orderConfirmation: (orderNumber: string, total: string) => Content;
  trackingCode: (orderNumber: string, code: string, minutes: number) => Content;
  accountCode: (code: string, minutes: number, purpose?: EmailAccountCodePurpose) => Content;
  accountSecurityNotice: (event: EmailSecurityEvent) => Content;
  waitlistConfirmation: (confirmUrl: string, forgetUrl: string) => Content;
  newsletterConfirm: (confirmUrl: string, unsubscribeUrl: string) => Content;
  supportReceived: (ticketNumber: number, ticketUrl: string) => Content;
  supportReply: (ticketNumber: number, ticketUrl: string) => Content;
  shippingNotice: (
    orderNumber: string,
    trackingUrl: string | null,
    trackingCode: string | null,
  ) => Content;
  deliveryNotice: (orderNumber: string) => Content;
  orderCancelled: (orderNumber: string, orderUrl: string) => Content;
};

const text = (value: string): Block => ({ type: "paragraph", text: value });
const small = (value: string, url?: string): Block => ({ type: "muted", text: value, url });
const alert = (value: string): Block => ({ type: "notice", tone: EmailTone.Alert, text: value });
const code = (label: string, value: string): Block => ({ type: "codeBox", label, code: value });
const action = (label: string, intro: string, url: string, fallback = false): Block => ({
  type: "button",
  label,
  intro,
  url,
  fallback,
});
const blocks = (...parts: (Block | null)[]) => parts.filter((part) => part !== null);

const securityBlocks = (event: string, advice: string | null) =>
  blocks(text(event), advice ? alert(advice) : null);

const COPY: Record<EmailLocale, Copy> = {
  [EmailLocale.PtPt]: {
    orderConfirmation: (orderNumber, total) => ({
      subject: `Recebemos o seu pedido ${orderNumber}`,
      preheader: "O seu pedido está confirmado.",
      blocks: blocks(
        text(`O seu pedido ${orderNumber} está confirmado. Total: ${total}.`),
        text("Avisamos quando seguir viagem."),
      ),
    }),
    trackingCode: (orderNumber, value, minutes) => ({
      subject: `O seu código para acompanhar o pedido ${orderNumber}`,
      preheader: `Vale por ${minutes} minutos.`,
      blocks: blocks(
        code("Código", value),
        text(`Vale por ${minutes} minutos e só pode ser usado uma vez.`),
        small("Se não pediu, ignore esta mensagem."),
      ),
    }),
    accountCode: (value, minutes, purpose) => ({
      subject: "O seu código de acesso",
      preheader: `Vale por ${minutes} minutos.`,
      blocks: blocks(
        code("Código", value),
        purpose === EmailAccountCodePurpose.LinkGoogle
          ? text("Este código serve para ligar uma conta Google à sua conta.")
          : purpose === EmailAccountCodePurpose.ChangeEmail
            ? text("Este código serve para confirmar o novo e-mail da sua conta.")
            : null,
        text(`Vale por ${minutes} minutos e só pode ser usado uma vez.`),
        small("Se não pediu, ignore esta mensagem."),
      ),
    }),
    accountSecurityNotice: (event) => ({
      subject: "Alteração de segurança na sua conta",
      preheader: "Veja o que mudou na sua conta.",
      blocks: securityBlocks(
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
      preheader: "Para entrar na lista de espera.",
      blocks: blocks(
        action(
          "Confirmar e-mail",
          "Para entrar na lista de espera, confirme aqui",
          confirmUrl,
          true,
        ),
        small("Quer sair? Apague os seus dados aqui", forgetUrl),
      ),
    }),
    newsletterConfirm: (confirmUrl, unsubscribeUrl) => ({
      subject: "Confirme a sua subscrição",
      preheader: "Falta só um clique.",
      blocks: blocks(
        action(
          "Confirmar subscrição",
          "Para receber novidades da Memoria Print por e-mail, confirme a sua subscrição aqui",
          confirmUrl,
          true,
        ),
        small(
          "Se não foi você, ignore esta mensagem: sem confirmação, o seu e-mail não fica na lista e será apagado.",
        ),
        small("Não quer receber? Apague o seu e-mail aqui", unsubscribeUrl),
      ),
    }),
    supportReceived: (_ticketNumber, ticketUrl) => ({
      subject: `Recebemos o seu pedido de apoio`,
      preheader: "Já está com a nossa equipa.",
      blocks: blocks(
        text(`Recebemos o seu pedido de apoio. Já está nas mãos da nossa equipa.`),
        action("Ver o pedido de apoio", "Pode acompanhá-lo na sua conta", ticketUrl),
        small("Para ver o pedido, entre na sua conta."),
      ),
    }),
    supportReply: (_ticketNumber, ticketUrl) => ({
      subject: `A nossa equipa respondeu ao seu pedido`,
      preheader: "Leia a resposta na sua conta.",
      blocks: blocks(
        text(`A nossa equipa respondeu ao seu pedido de apoio.`),
        action("Ler a resposta", "Leia a resposta na sua conta", ticketUrl),
        small("Para ver a resposta, entre na sua conta."),
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl, trackingCode) => ({
      subject: `O seu pedido ${orderNumber} seguiu viagem`,
      preheader: "Acompanhe a entrega.",
      blocks: blocks(
        text(`O pedido ${orderNumber} já está a caminho.`),
        trackingCode ? code("Código de rastreio", trackingCode) : null,
        trackingUrl ? action("Acompanhar envio", "Acompanhe aqui", trackingUrl) : null,
      ),
    }),
    deliveryNotice: (orderNumber) => ({
      subject: `O seu pedido ${orderNumber} chegou`,
      preheader: "Esperamos que esta memória encontre o seu lugar.",
      blocks: blocks(
        text(`O pedido ${orderNumber} foi entregue.`),
        text("Esperamos que esta memória encontre o seu lugar aí em casa."),
      ),
    }),
    orderCancelled: (orderNumber, orderUrl) => ({
      subject: `A sua encomenda ${orderNumber} foi cancelada`,
      preheader: "Veja os detalhes na sua conta.",
      blocks: blocks(
        text(
          `A encomenda ${orderNumber} foi cancelada. O valor pago será devolvido ao meio de pagamento original.`,
        ),
        action("Ver a encomenda", "Veja a encomenda na sua conta", orderUrl),
      ),
    }),
  },
  [EmailLocale.PtBr]: {
    orderConfirmation: (orderNumber, total) => ({
      subject: `Recebemos o seu pedido ${orderNumber}`,
      preheader: "O seu pedido está confirmado.",
      blocks: blocks(
        text(`O seu pedido ${orderNumber} está confirmado. Total: ${total}.`),
        text("Avisamos quando ele seguir viagem."),
      ),
    }),
    trackingCode: (orderNumber, value, minutes) => ({
      subject: `Seu código para acompanhar o pedido ${orderNumber}`,
      preheader: `Vale por ${minutes} minutos.`,
      blocks: blocks(
        code("Código", value),
        text(`Vale por ${minutes} minutos e só pode ser usado uma vez.`),
        small("Se não foi você, ignore esta mensagem."),
      ),
    }),
    accountCode: (value, minutes, purpose) => ({
      subject: "Seu código de acesso",
      preheader: `Vale por ${minutes} minutos.`,
      blocks: blocks(
        code("Código", value),
        purpose === EmailAccountCodePurpose.LinkGoogle
          ? text("Este código serve para ligar uma conta Google à sua conta.")
          : purpose === EmailAccountCodePurpose.ChangeEmail
            ? text("Este código serve para confirmar o novo e-mail da sua conta.")
            : null,
        text(`Vale por ${minutes} minutos e só pode ser usado uma vez.`),
        small("Se não foi você, ignore esta mensagem."),
      ),
    }),
    accountSecurityNotice: (event) => ({
      subject: "Alteração de segurança na sua conta",
      preheader: "Veja o que mudou na sua conta.",
      blocks: securityBlocks(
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
      preheader: "Para entrar na lista de espera.",
      blocks: blocks(
        action(
          "Confirmar e-mail",
          "Para entrar na lista de espera, confirme aqui",
          confirmUrl,
          true,
        ),
        small("Quer sair? Apague seus dados aqui", forgetUrl),
      ),
    }),
    newsletterConfirm: (confirmUrl, unsubscribeUrl) => ({
      subject: "Confirme a sua inscrição",
      preheader: "Falta só um clique.",
      blocks: blocks(
        action(
          "Confirmar inscrição",
          "Para receber novidades da Memoria Print por e-mail, confirme a sua inscrição aqui",
          confirmUrl,
          true,
        ),
        small(
          "Se não foi você, ignore esta mensagem: sem confirmação, seu e-mail não fica na lista e será apagado.",
        ),
        small("Não quer receber? Apague seu e-mail aqui", unsubscribeUrl),
      ),
    }),
    supportReceived: (_ticketNumber, ticketUrl) => ({
      subject: `Recebemos o seu pedido de ajuda`,
      preheader: "Ele já está com a nossa equipe.",
      blocks: blocks(
        text(`Recebemos o seu pedido de ajuda. Ele já está com a nossa equipe.`),
        action("Ver o pedido de ajuda", "Você pode acompanhar na sua conta", ticketUrl),
        small("Para ver o pedido, entre na sua conta."),
      ),
    }),
    supportReply: (_ticketNumber, ticketUrl) => ({
      subject: `A nossa equipe respondeu ao seu pedido`,
      preheader: "Leia a resposta na sua conta.",
      blocks: blocks(
        text(`A nossa equipe respondeu ao seu pedido de ajuda.`),
        action("Ler a resposta", "Leia a resposta na sua conta", ticketUrl),
        small("Para ver a resposta, entre na sua conta."),
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl, trackingCode) => ({
      subject: `Seu pedido ${orderNumber} seguiu viagem`,
      preheader: "Acompanhe a entrega.",
      blocks: blocks(
        text(`O pedido ${orderNumber} já está a caminho.`),
        trackingCode ? code("Código de rastreio", trackingCode) : null,
        trackingUrl ? action("Acompanhar envio", "Acompanhe aqui", trackingUrl) : null,
      ),
    }),
    deliveryNotice: (orderNumber) => ({
      subject: `Seu pedido ${orderNumber} chegou`,
      preheader: "Esperamos que essa memória encontre o lugar dela.",
      blocks: blocks(
        text(`O pedido ${orderNumber} foi entregue.`),
        text("Esperamos que essa memória encontre o lugar dela na sua casa."),
      ),
    }),
    orderCancelled: (orderNumber, orderUrl) => ({
      subject: `Seu pedido ${orderNumber} foi cancelado`,
      preheader: "Veja os detalhes na sua conta.",
      blocks: blocks(
        text(
          `O pedido ${orderNumber} foi cancelado. O valor pago será devolvido ao meio de pagamento original.`,
        ),
        action("Ver o pedido", "Veja o pedido na sua conta", orderUrl),
      ),
    }),
  },
  [EmailLocale.En]: {
    orderConfirmation: (orderNumber, total) => ({
      subject: `We received your order ${orderNumber}`,
      preheader: "Your order is confirmed.",
      blocks: blocks(
        text(`Your order ${orderNumber} is confirmed. Total: ${total}.`),
        text("We will let you know when it ships."),
      ),
    }),
    trackingCode: (orderNumber, value, minutes) => ({
      subject: `Your code to follow order ${orderNumber}`,
      preheader: `Valid for ${minutes} minutes.`,
      blocks: blocks(
        code("Code", value),
        text(`It is valid for ${minutes} minutes and works once.`),
        small("If you did not ask for it, ignore this message."),
      ),
    }),
    accountCode: (value, minutes, purpose) => ({
      subject: "Your sign-in code",
      preheader: `Valid for ${minutes} minutes.`,
      blocks: blocks(
        code("Code", value),
        purpose === EmailAccountCodePurpose.LinkGoogle
          ? text("This code is used to link a Google account to your account.")
          : purpose === EmailAccountCodePurpose.ChangeEmail
            ? text("This code is used to confirm the new e-mail of your account.")
            : null,
        text(`It is valid for ${minutes} minutes and works once.`),
        small("If you did not ask for it, ignore this message."),
      ),
    }),
    accountSecurityNotice: (event) => ({
      subject: "Security change on your account",
      preheader: "See what changed on your account.",
      blocks: securityBlocks(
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
      preheader: "To join the waitlist.",
      blocks: blocks(
        action("Confirm e-mail", "To join the waitlist, confirm here", confirmUrl, true),
        small("Want out? Delete your data here", forgetUrl),
      ),
    }),
    newsletterConfirm: (confirmUrl, unsubscribeUrl) => ({
      subject: "Confirm your subscription",
      preheader: "Just one click left.",
      blocks: blocks(
        action(
          "Confirm subscription",
          "To receive news from Memoria Print by email, confirm your subscription here",
          confirmUrl,
          true,
        ),
        small(
          "If this was not you, ignore this message: without confirmation your email is not added to the list and will be deleted.",
        ),
        small("Do not want it? Delete your email here", unsubscribeUrl),
      ),
    }),
    supportReceived: (_ticketNumber, ticketUrl) => ({
      subject: `We received your support request`,
      preheader: "It is now with our team.",
      blocks: blocks(
        text(`We received your support request. It is now with our team.`),
        action("View support request", "You can follow it in your account", ticketUrl),
        small("To view the request, sign in to your account."),
      ),
    }),
    supportReply: (_ticketNumber, ticketUrl) => ({
      subject: `Our team replied to your request`,
      preheader: "Read the reply in your account.",
      blocks: blocks(
        text(`Our team replied to your support request.`),
        action("Read the reply", "Read the reply in your account", ticketUrl),
        small("To view the reply, sign in to your account."),
      ),
    }),
    shippingNotice: (orderNumber, trackingUrl, trackingCode) => ({
      subject: `Your order ${orderNumber} has shipped`,
      preheader: "Track the delivery.",
      blocks: blocks(
        text(`Order ${orderNumber} is on its way.`),
        trackingCode ? code("Tracking code", trackingCode) : null,
        trackingUrl ? action("Track shipment", "Follow it here", trackingUrl) : null,
      ),
    }),
    deliveryNotice: (orderNumber) => ({
      subject: `Your order ${orderNumber} has arrived`,
      preheader: "We hope this memory finds its place.",
      blocks: blocks(
        text(`Order ${orderNumber} was delivered.`),
        text("We hope this memory finds its place in your home."),
      ),
    }),
    orderCancelled: (orderNumber, orderUrl) => ({
      subject: `Order ${orderNumber} was cancelled`,
      preheader: "See the details in your account.",
      blocks: blocks(
        text(
          `Order ${orderNumber} was cancelled. The amount paid will be returned to the original payment method.`,
        ),
        action("View order", "See the order in your account", orderUrl),
      ),
    }),
  },
};

const FOOTER_KINDS: Record<EmailTemplate, EmailFooterKind> = {
  [EmailTemplate.OrderConfirmation]: EmailFooterKind.Order,
  [EmailTemplate.TrackingCode]: EmailFooterKind.Account,
  [EmailTemplate.AccountCode]: EmailFooterKind.Account,
  [EmailTemplate.AccountSecurityNotice]: EmailFooterKind.Account,
  [EmailTemplate.WaitlistConfirmation]: EmailFooterKind.Request,
  [EmailTemplate.NewsletterConfirm]: EmailFooterKind.Request,
  [EmailTemplate.SupportReceived]: EmailFooterKind.Request,
  [EmailTemplate.SupportReply]: EmailFooterKind.Request,
  [EmailTemplate.ShippingNotice]: EmailFooterKind.Order,
  [EmailTemplate.DeliveryNotice]: EmailFooterKind.Order,
  [EmailTemplate.OrderCancelled]: EmailFooterKind.Order,
};

const PORTUGUESE = "pt";

export const WAITLIST_CONFIRM_PATH = "/shop/waitlist/confirm";
export const WAITLIST_FORGET_PATH = "/shop/waitlist/forget";
export const NEWSLETTER_CONFIRM_PATH = "/newsletter/confirm";
export const NEWSLETTER_UNSUBSCRIBE_PATH = "/newsletter/unsubscribe";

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

const contentOf = (locale: EmailLocale, input: TemplateInput): Content => {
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

export type RenderOptions = { siteUrl?: string | undefined };

export const renderEmail = (
  rawLocale: string,
  input: TemplateInput,
  options: RenderOptions = {},
): RenderedEmail => {
  const locale = resolveEmailLocale(rawLocale);
  const { subject, preheader, blocks: parts } = contentOf(locale, input);
  return {
    subject,
    text: renderBlocksText(parts),
    html: emailLayout({
      locale,
      preheader,
      title: subject,
      body: renderBlocksHtml(parts, locale),
      footerKind: FOOTER_KINDS[input.template],
      siteUrl: options.siteUrl,
    }),
  };
};
