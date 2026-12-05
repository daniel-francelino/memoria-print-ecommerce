import {
  EmailNotConfiguredError,
  type EmailMessage,
  type EmailSender,
} from "@/lib/shared/email/types";

export const createNotConfiguredEmailSender = (): EmailSender => ({
  send: async () => {
    throw new EmailNotConfiguredError();
  },
});

export type FakeEmailSender = EmailSender & {
  sent: EmailMessage[];
  failNext: (error: Error) => void;
};

export const createFakeEmailSender = (): FakeEmailSender => {
  const sent: EmailMessage[] = [];
  let pending: Error | null = null;
  return {
    sent,
    failNext: (error) => {
      pending = error;
    },
    send: async (message) => {
      if (pending) {
        const error = pending;
        pending = null;
        throw error;
      }
      sent.push(message);
      return { providerMessageId: null };
    },
  };
};
