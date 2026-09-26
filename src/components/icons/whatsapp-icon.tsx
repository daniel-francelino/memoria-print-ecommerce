import { MessageCircle, Phone } from "lucide-react";

/**
 * WhatsApp-style glyph (a phone inside a chat bubble), composed from the
 * same lucide-react icons used elsewhere on the site instead of hand-drawn
 * SVG paths — lucide doesn't ship brand/logo icons, but its primitives do,
 * and reusing them guarantees clean, tested curves.
 */
export function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <span className={`relative inline-flex ${className}`} aria-hidden="true">
      <MessageCircle className="h-full w-full" strokeWidth={1.8} />
      <Phone className="absolute inset-0 m-auto h-[52%] w-[52%]" strokeWidth={2.4} />
    </span>
  );
}
