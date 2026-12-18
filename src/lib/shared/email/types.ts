import type { ValueOf } from "@/lib/shared/enums";

export const EmailTemplate = {
  OrderConfirmation: "order_confirmation",
  TrackingCode: "tracking_code",
  AccountCode: "account_code",
  AccountSecurityNotice: "account_security_notice",
  WaitlistConfirmation: "waitlist_confirmation",
  NewsletterConfirm: "newsletter_confirm",
  SupportReceived: "support_received",
  SupportReply: "support_reply",
  ShippingNotice: "shipping_notice",
  ProductionNotice: "production_notice",
  DeliveryNotice: "delivery_notice",
  OrderCancelled: "order_cancelled",
  PaymentReminder: "payment_reminder",
  LatePaymentDecision: "late_payment_decision",
  ReviewRequest: "review_request",
} as const;
export type EmailTemplate = ValueOf<typeof EmailTemplate>;

export const LatePaymentDecision = {
  RefundRequested: "refund_requested",
  OrderAccepted: "order_accepted",
} as const;
export type LatePaymentDecision = ValueOf<typeof LatePaymentDecision>;

export const EmailSecurityEvent = {
  PasswordChanged: "password_changed",
  CredentialAdded: "credential_added",
  CredentialRemoved: "credential_removed",
  Locked: "locked",
  EmailChanged: "email_changed",
  SessionsRevoked: "sessions_revoked",
  EmailChangeBlocked: "email_change_blocked",
  AccountErased: "account_erased",
  DataExported: "data_exported",
} as const;
export type EmailSecurityEvent = ValueOf<typeof EmailSecurityEvent>;

export const EmailAccountCodePurpose = {
  LinkGoogle: "link_google",
  ChangeEmail: "change_email",
} as const;
export type EmailAccountCodePurpose = ValueOf<typeof EmailAccountCodePurpose>;

export const EmailLocale = {
  PtPt: "pt-PT",
  PtBr: "pt-BR",
  En: "en",
} as const;
export type EmailLocale = ValueOf<typeof EmailLocale>;

export const PAYMENT_REMINDER_DELAY_MINUTES = 60;

export const EMAIL_JOB_KIND = "email.send";
export const EMAIL_MAX_ATTEMPTS = 5;
export const EMAIL_NOT_CONFIGURED = "email_not_configured";

export const EmailKind = {
  Transactional: "transactional",
  Marketing: "marketing",
} as const;
export type EmailKind = ValueOf<typeof EmailKind>;

export const EMAIL_PERMANENT = "email_permanent";
export const EMAIL_RETRYABLE = "email_retryable";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
  kind: EmailKind;
  html?: string | undefined;
  replyTo?: string | undefined;
  headers?: Readonly<Record<string, string>> | undefined;
  tags?: Readonly<Record<string, string>> | undefined;
};

export type EmailSendResult = {
  providerMessageId: string | null;
};

export type EmailSender = {
  send: (message: EmailMessage, signal?: AbortSignal) => Promise<EmailSendResult>;
};

export class EmailNotConfiguredError extends Error {
  constructor() {
    super(EMAIL_NOT_CONFIGURED);
    this.name = "EmailNotConfiguredError";
  }
}

export const EMAIL_PROVIDER_REJECTED = "email_provider_rejected";

export class EmailProviderConfigError extends EmailNotConfiguredError {
  readonly reason: string;

  constructor(reason: string) {
    super();
    this.name = "EmailProviderConfigError";
    this.reason = reason;
  }
}

export class EmailPermanentError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(EMAIL_PERMANENT);
    this.name = "EmailPermanentError";
    this.reason = reason;
  }
}

export class EmailRetryableError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(EMAIL_RETRYABLE);
    this.name = "EmailRetryableError";
    this.reason = reason;
  }
}
