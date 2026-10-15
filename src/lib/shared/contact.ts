export const WHATSAPP_NUMBER = "351926855686";
export const EMAIL_ADDRESS = "hello@memoriaprint.pt";
export const INSTAGRAM_URL = "https://www.instagram.com/memoriaprint_/";
export const SITE_URL = "https://memoriaprint.pt";

export function whatsappUrl(message: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function mailtoUrl(subject: string) {
  return `mailto:${EMAIL_ADDRESS}?subject=${encodeURIComponent(subject)}`;
}
