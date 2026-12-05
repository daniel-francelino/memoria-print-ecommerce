const EXTENSION = String.raw`(\.[cm]?[jt]s)?`;

export const SERVICE_ROLE_SOURCE_PATTERNS = [
  String.raw`(^|/)supabase/(\./)*service(\.server)?${EXTENSION}$`,
  String.raw`^(\./)+service(\.server)?${EXTENSION}$`,
];

const matchers = SERVICE_ROLE_SOURCE_PATTERNS.map((pattern) => new RegExp(pattern));

export const isServiceRoleSource = (source) =>
  typeof source === "string" && matchers.some((matcher) => matcher.test(source));
