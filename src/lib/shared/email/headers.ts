export const LIST_UNSUBSCRIBE_HEADER = "List-Unsubscribe";
export const LIST_UNSUBSCRIBE_POST_HEADER = "List-Unsubscribe-Post";
export const LIST_UNSUBSCRIBE_POST_VALUE = "List-Unsubscribe=One-Click";

const HEADER_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9-]{0,63}$/;
const HEADER_VALUE_MAX = 998;
const DELETE_CODE = 127;
const SPACE_CODE = 32;
const UNSAFE_URL_CHARACTERS = /[<>\s,]/;

const RESERVED_HEADERS = new Set(
  [
    "from",
    "to",
    "cc",
    "bcc",
    "subject",
    "reply-to",
    "sender",
    "date",
    "message-id",
    "content-type",
    "content-transfer-encoding",
    "mime-version",
    "return-path",
    "received",
    "authorization",
    "host",
  ].map((name) => name.toLowerCase()),
);

export type EmailHeaders = Readonly<Record<string, string>>;

const hasControlCharacter = (value: string) =>
  Array.from(value).some((char) => {
    const code = char.charCodeAt(0);
    return code < SPACE_CODE || code === DELETE_CODE;
  });

export const isSafeHeaderValue = (value: string) =>
  value.length > 0 && value.length <= HEADER_VALUE_MAX && !hasControlCharacter(value);

export const sanitizeEmailHeaders = (headers: EmailHeaders | undefined): EmailHeaders => {
  const clean: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (!HEADER_NAME_PATTERN.test(name)) continue;
    if (RESERVED_HEADERS.has(name.toLowerCase())) continue;
    if (!isSafeHeaderValue(value)) continue;
    clean[name] = value;
  }
  return clean;
};

const isHttpsUrl = (value: string) => {
  if (UNSAFE_URL_CHARACTERS.test(value)) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const isMailto = (value: string) =>
  value.startsWith("mailto:") && !UNSAFE_URL_CHARACTERS.test(value) && value.length > 7;

export type ListUnsubscribeInput = {
  httpsUrl?: string | undefined;
  mailto?: string | undefined;
  oneClick?: boolean | undefined;
};

export const buildListUnsubscribeHeaders = (input: ListUnsubscribeInput): EmailHeaders => {
  const targets: string[] = [];
  const httpsUrl = input.httpsUrl && isHttpsUrl(input.httpsUrl) ? input.httpsUrl : undefined;
  if (httpsUrl) targets.push(`<${httpsUrl}>`);
  if (input.mailto && isMailto(input.mailto)) targets.push(`<${input.mailto}>`);
  if (targets.length === 0) return {};
  const headers: Record<string, string> = {
    [LIST_UNSUBSCRIBE_HEADER]: targets.join(", "),
  };
  if (input.oneClick && httpsUrl) {
    headers[LIST_UNSUBSCRIBE_POST_HEADER] = LIST_UNSUBSCRIBE_POST_VALUE;
  }
  return headers;
};
