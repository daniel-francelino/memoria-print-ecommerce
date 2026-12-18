const SUBSCRIBER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID_LENGTH = 36;
const MAC_LENGTH = 43;
const MESSAGE_PREFIX = "newsletter-unsub:";
const DEV_SECRET = "newsletter-dev-secret";

export const NEWSLETTER_UNSUBSCRIBE_TOKEN_LENGTH = ID_LENGTH + MAC_LENGTH;
export const NEWSLETTER_UNSUBSCRIBE_TOKEN_PATTERN = /^[0-9a-f-]{36}[A-Za-z0-9_-]{43}$/;
export const NEWSLETTER_ONE_CLICK_PATH = "/api/email/unsubscribe";
export const NEWSLETTER_LIST_UNSUBSCRIBE_POST = "List-Unsubscribe=One-Click";

export const newsletterUnsubscribeSecretOf = (raw: string | undefined, production: boolean) =>
  raw?.trim() || (production ? null : DEV_SECRET);

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const macOf = async (secret: string, id: string) => {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(MESSAGE_PREFIX + id));
  return base64Url(new Uint8Array(mac));
};

const sameText = (left: string, right: string) => {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
};

export const buildNewsletterUnsubscribeToken = async (
  secret: string,
  subscriberId: string,
): Promise<string> => {
  const id = subscriberId.toLowerCase();
  if (!SUBSCRIBER_ID_PATTERN.test(id)) throw new Error("newsletter_subscriber_id_invalid");
  return id + (await macOf(secret, id));
};

export const verifyNewsletterUnsubscribeToken = async (
  secret: string,
  token: string,
): Promise<string | null> => {
  if (!NEWSLETTER_UNSUBSCRIBE_TOKEN_PATTERN.test(token)) return null;
  const id = token.slice(0, ID_LENGTH);
  if (!SUBSCRIBER_ID_PATTERN.test(id)) return null;
  return sameText(await macOf(secret, id), token.slice(ID_LENGTH)) ? id : null;
};

export const buildListUnsubscribeHeader = (url: string) => `<${url}>`;
