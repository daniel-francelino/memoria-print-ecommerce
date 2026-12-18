import type { TemplateInput } from "@/lib/shared/email/templates";
import {
  EmailAccountCodePurpose,
  EmailSecurityEvent,
  EmailTemplate,
  LatePaymentDecision,
} from "@/lib/shared/email/types";

const PUBLIC_ORDER_CODE = "MP-2026-0042";
const CONFIRM_URL = "https://memoriaprint.pt/shop/waitlist/confirm?token=preview-confirm";
const FORGET_URL = "https://memoriaprint.pt/shop/waitlist/forget?token=preview-forget";
const NEWSLETTER_CONFIRM_URL = "https://memoriaprint.pt/newsletter/confirm?token=preview-confirm";
const NEWSLETTER_UNSUBSCRIBE_URL =
  "https://memoriaprint.pt/newsletter/unsubscribe?token=preview-unsubscribe";
const TICKET_URL = "https://memoriaprint.pt/pt/conta/apoio/42";
const ORDER_URL = "https://memoriaprint.pt/pt/conta/pedidos/MP-2026-0042";
const REVIEW_URL = "https://memoriaprint.pt/pt/review?token=preview-review";
const PAY_URL = "https://memoriaprint.pt/pt/conta/pedidos/OS-2027-0042";
const TRACKING_URL = "https://tracking.example.com/AB123456789PT?lang=pt&ref=memoria";
const TRACKING_CODE = "AB123456789PT";
const ACCOUNT_CODE = "482913";
const ORDER_CODE = "703518";
const CODE_MINUTES = 15;

export const PREVIEW_FIXTURES: readonly TemplateInput[] = [
  {
    template: EmailTemplate.OrderConfirmation,
    orderCode: PUBLIC_ORDER_CODE,
    totalCents: 12990,
    currency: "EUR",
  },
  {
    template: EmailTemplate.TrackingCode,
    orderCode: PUBLIC_ORDER_CODE,
    code: ORDER_CODE,
    minutes: CODE_MINUTES,
  },
  { template: EmailTemplate.AccountCode, code: ACCOUNT_CODE, minutes: CODE_MINUTES },
  {
    template: EmailTemplate.AccountCode,
    code: ACCOUNT_CODE,
    minutes: CODE_MINUTES,
    purpose: EmailAccountCodePurpose.LinkGoogle,
  },
  {
    template: EmailTemplate.AccountCode,
    code: ACCOUNT_CODE,
    minutes: CODE_MINUTES,
    purpose: EmailAccountCodePurpose.ChangeEmail,
  },
  ...Object.values(EmailSecurityEvent).map((event): TemplateInput => ({
    template: EmailTemplate.AccountSecurityNotice,
    event,
  })),
  {
    template: EmailTemplate.WaitlistConfirmation,
    confirmUrl: CONFIRM_URL,
    forgetUrl: FORGET_URL,
  },
  {
    template: EmailTemplate.NewsletterConfirm,
    confirmUrl: NEWSLETTER_CONFIRM_URL,
    unsubscribeUrl: NEWSLETTER_UNSUBSCRIBE_URL,
  },
  { template: EmailTemplate.SupportReceived, ticketNumber: 42, ticketUrl: TICKET_URL },
  { template: EmailTemplate.SupportReply, ticketNumber: 42, ticketUrl: TICKET_URL },
  {
    template: EmailTemplate.ShippingNotice,
    orderCode: PUBLIC_ORDER_CODE,
    trackingUrl: TRACKING_URL,
    trackingCode: TRACKING_CODE,
  },
  { template: EmailTemplate.ShippingNotice, orderCode: PUBLIC_ORDER_CODE, trackingUrl: null },
  {
    template: EmailTemplate.ShippingNotice,
    orderCode: PUBLIC_ORDER_CODE,
    trackingUrl: null,
    trackingCode: TRACKING_CODE,
  },
  {
    template: EmailTemplate.ShippingNotice,
    orderCode: PUBLIC_ORDER_CODE,
    trackingUrl: TRACKING_URL,
  },
  { template: EmailTemplate.DeliveryNotice, orderCode: PUBLIC_ORDER_CODE },
  { template: EmailTemplate.OrderCancelled, orderCode: PUBLIC_ORDER_CODE, orderUrl: ORDER_URL },
  { template: EmailTemplate.ProductionNotice, orderCode: PUBLIC_ORDER_CODE },
  {
    template: EmailTemplate.LatePaymentDecision,
    orderCode: PUBLIC_ORDER_CODE,
    amountCents: 4990,
    currency: "EUR",
    decision: LatePaymentDecision.RefundRequested,
  },
  {
    template: EmailTemplate.LatePaymentDecision,
    orderCode: PUBLIC_ORDER_CODE,
    amountCents: 4990,
    currency: "EUR",
    decision: LatePaymentDecision.OrderAccepted,
  },
  {
    template: EmailTemplate.PaymentReminder,
    orderCode: PUBLIC_ORDER_CODE,
    totalCents: 4990,
    currency: "EUR",
    payUrl: PAY_URL,
  },
  {
    template: EmailTemplate.ReviewRequest,
    productName: "Serra da Estrela A3",
    reviewUrl: REVIEW_URL,
    unsubscribeUrl: NEWSLETTER_UNSUBSCRIBE_URL,
  },
];
