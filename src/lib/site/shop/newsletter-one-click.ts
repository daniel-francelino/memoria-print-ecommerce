import {
  NEWSLETTER_LIST_UNSUBSCRIBE_POST,
  NEWSLETTER_UNSUBSCRIBE_TOKEN_PATTERN,
} from "@/lib/shared/email/newsletter-unsubscribe-token";
import { NEWSLETTER_UNSUBSCRIBE_PATH } from "@/lib/shared/email/templates";
import { NewsletterUnsubscribeStatus } from "@/lib/site/newsletter/newsletter-types";
import { runNewsletterUnsubscribe, type NewsletterDeps } from "@/lib/site/shop/newsletter";

export const OneClickStatus = {
  Ok: 200,
  Redirect: 303,
  BadRequest: 400,
  MethodNotAllowed: 405,
  PayloadTooLarge: 413,
} as const;

export const ONE_CLICK_BODY_MAX_BYTES = 1024;
const TOKEN_PARAM = "token";
const ALLOWED_METHODS = "GET, POST";
const ONE_CLICK_FIELD = NEWSLETTER_LIST_UNSUBSCRIBE_POST.split("=")[0] ?? "";
const ONE_CLICK_VALUE = NEWSLETTER_LIST_UNSUBSCRIBE_POST.split("=")[1] ?? "";

export type OneClickContext = {
  deps: NewsletterDeps;
  ipHashOf: (request: Request) => Promise<string>;
};

const tokenOf = (request: Request) => {
  const token = new URL(request.url).searchParams.get(TOKEN_PARAM) ?? "";
  return NEWSLETTER_UNSUBSCRIBE_TOKEN_PATTERN.test(token) ? token : null;
};

const reply = (status: number, headers?: Record<string, string>) =>
  new Response(null, { status, headers: { "cache-control": "no-store", ...headers } });

const redirectToPage = (request: Request, token: string | null) => {
  const target = new URL(NEWSLETTER_UNSUBSCRIBE_PATH, request.url);
  if (token) target.searchParams.set(TOKEN_PARAM, token);
  return reply(OneClickStatus.Redirect, { location: target.toString() });
};

const isOneClickBody = (body: string) =>
  new URLSearchParams(body).get(ONE_CLICK_FIELD) === ONE_CLICK_VALUE;

export const handleOneClickUnsubscribe = async (
  request: Request,
  context: OneClickContext,
): Promise<Response> => {
  if (request.method === "GET") return redirectToPage(request, tokenOf(request));
  if (request.method !== "POST") {
    return reply(OneClickStatus.MethodNotAllowed, { allow: ALLOWED_METHODS });
  }
  const body = await request.text();
  if (body.length > ONE_CLICK_BODY_MAX_BYTES) return reply(OneClickStatus.PayloadTooLarge);
  const token = tokenOf(request);
  if (!token || !isOneClickBody(body)) return reply(OneClickStatus.BadRequest);
  const result = await runNewsletterUnsubscribe(
    context.deps,
    { ipHash: await context.ipHashOf(request) },
    token,
  );
  return reply(
    result.status === NewsletterUnsubscribeStatus.Unsubscribed
      ? OneClickStatus.Ok
      : OneClickStatus.BadRequest,
  );
};
