export function logError(...details: unknown[]) {
  // eslint-disable-next-line no-console
  console.error(...details);
}

export function errorLabel(error: unknown): string {
  if (typeof error !== "object" || error === null) return "unknown";
  const { name, code } = error as { name?: unknown; code?: unknown };
  const parts = [name, code].filter((part): part is string => typeof part === "string");
  return parts.length > 0 ? parts.join(":") : "unknown";
}
