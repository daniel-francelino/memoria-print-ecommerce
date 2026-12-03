const AT = "@";
const MASK = "***";

export const maskNewsletterEmail = (email: string): string => {
  const at = email.lastIndexOf(AT);
  if (at < 1) return MASK;
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${email.slice(0, 1)}${MASK}${AT}${domain.slice(0, 1)}${MASK}${tld}`;
};
