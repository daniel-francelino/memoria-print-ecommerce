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
  DeliveryNotice: "delivery_notice",
} as const;
export type EmailTemplate = ValueOf<typeof EmailTemplate>;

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

export const EMAIL_JOB_KIND = "email.send";
export const EMAIL_MAX_ATTEMPTS = 5;
export const EMAIL_NOT_CONFIGURED = "email_not_configured";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
};

export type EmailSender = {
  send: (message: EmailMessage, signal?: AbortSignal) => Promise<void>;
};

export class EmailNotConfiguredError extends Error {
  constructor() {
    super(EMAIL_NOT_CONFIGURED);
    this.name = "EmailNotConfiguredError";
  }
}
