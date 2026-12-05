import { logError } from "@/lib/shared/logger";
import {
  EMAIL_CONFIG_TAG,
  EMAIL_HTTP_ENABLED_VALUE,
  EmailConfigIssue,
  EmailEnv,
  EmailProviderName,
  isKnownAppEnv,
  isLiveAppEnv,
  providerNameOf,
  type ReadEnv,
} from "@/lib/shared/email/config";
import { createBrevoEmailSender } from "@/lib/shared/email/brevo-sender";
import {
  createHttpEmailSender,
  readHttpFromAddresses,
  type EmailFetch,
} from "@/lib/shared/email/http-sender";
import { isSafeHeaderValue } from "@/lib/shared/email/headers";
import { createLogEmailSender, type EmailLogWriter } from "@/lib/shared/email/log-sender";
import { createNotConfiguredEmailSender } from "@/lib/shared/email/sender";
import { EmailKind, type EmailSender } from "@/lib/shared/email/types";

export type EmailFactoryOptions = {
  readEnv: ReadEnv;
  isProduction?: boolean;
  fetchImpl?: EmailFetch;
  logWriter?: EmailLogWriter;
  reportIssue?: (issue: EmailConfigIssue) => void;
};

const reportDefault = (issue: EmailConfigIssue) => logError(EMAIL_CONFIG_TAG, issue);

const isHttpsEndpoint = (raw: string) => {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
};

const notConfigured = (
  issue: EmailConfigIssue | null,
  report: (issue: EmailConfigIssue) => void,
): EmailSender => {
  if (issue) report(issue);
  return createNotConfiguredEmailSender();
};

const logSenderOrRefusal = (
  refused: boolean,
  options: EmailFactoryOptions,
  report: (issue: EmailConfigIssue) => void,
): EmailSender =>
  refused
    ? notConfigured(EmailConfigIssue.LogRefused, report)
    : createLogEmailSender(options.logWriter);

export const resolveEmailSender = (options: EmailFactoryOptions): EmailSender => {
  const { readEnv } = options;
  const isProduction = options.isProduction ?? import.meta.env.PROD;
  const report = options.reportIssue ?? reportDefault;
  const provider = providerNameOf(readEnv(EmailEnv.Provider));
  const appEnv = readEnv(EmailEnv.AppEnv);

  if (provider === null) return notConfigured(EmailConfigIssue.UnknownProvider, report);
  if (provider === EmailProviderName.None) return notConfigured(null, report);

  if (provider === EmailProviderName.Log) {
    return logSenderOrRefusal(isProduction || isLiveAppEnv(appEnv), options, report);
  }

  if (readEnv(EmailEnv.HttpEnabled)?.trim() !== EMAIL_HTTP_ENABLED_VALUE) {
    return notConfigured(EmailConfigIssue.HttpDisabled, report);
  }
  if (isProduction && !isKnownAppEnv(appEnv)) {
    return notConfigured(EmailConfigIssue.HttpEnvRequired, report);
  }
  const endpoint = readEnv(EmailEnv.HttpEndpoint)?.trim();
  const apiKey = readEnv(EmailEnv.HttpApiKey)?.trim();
  const from = readHttpFromAddresses(readEnv);
  if (!endpoint || !apiKey || !from.transactional) {
    return notConfigured(EmailConfigIssue.HttpIncomplete, report);
  }
  if (!isHttpsEndpoint(endpoint)) {
    return notConfigured(EmailConfigIssue.HttpEndpointInvalid, report);
  }
  const replyTo = readEnv(EmailEnv.ReplyTo)?.trim();
  const addresses = [from.transactional, from.marketing, replyTo].filter(
    (address): address is string => address !== undefined && address !== "",
  );
  if (!addresses.every(isSafeHeaderValue)) {
    return notConfigured(EmailConfigIssue.HttpAddressInvalid, report);
  }
  const transactional = createHttpEmailSender({
    endpoint,
    apiKey,
    from: {
      [EmailKind.Transactional]: from.transactional,
      [EmailKind.Marketing]: "",
    },
    replyTo: replyTo || undefined,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
  const marketing = resolveMarketingSender(options, from.marketing, replyTo || undefined);
  return {
    send: async (message, signal) => {
      if (message.kind !== EmailKind.Marketing) return transactional.send(message, signal);
      return (marketing ?? notConfigured(EmailConfigIssue.MarketingIncomplete, report)).send(
        message,
        signal,
      );
    },
  };
};

const resolveMarketingSender = (
  options: EmailFactoryOptions,
  from: string | undefined,
  replyTo: string | undefined,
): EmailSender | null => {
  const endpoint = options.readEnv(EmailEnv.MarketingEndpoint)?.trim();
  const apiKey = options.readEnv(EmailEnv.MarketingApiKey)?.trim();
  if (!endpoint || !apiKey || !from) return null;
  if (!isHttpsEndpoint(endpoint) || !isSafeHeaderValue(from)) return null;
  return createBrevoEmailSender({
    endpoint,
    apiKey,
    from,
    replyTo,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
};

export const createEmailSender = (options: EmailFactoryOptions): EmailSender => ({
  send: (message, signal) => resolveEmailSender(options).send(message, signal),
});
