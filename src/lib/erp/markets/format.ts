export function joinCodes(codes: readonly string[]): string {
  if (codes.length <= 1) return codes.join("");
  return `${codes.slice(0, -1).join(", ")} e ${codes[codes.length - 1]}`;
}
