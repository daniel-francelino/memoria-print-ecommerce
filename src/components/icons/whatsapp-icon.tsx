/** WhatsApp glyph, drawn to match the stroke weight of the lucide-react icons used alongside it. */
export function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5a9.3 9.3 0 0 0-8 14l-1 4 4.2-1a9.3 9.3 0 1 0 4.8-17Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.7 8.4c.2-.5.5-.5.7-.5h.5c.2 0 .4 0 .5.4.2.5.6 1.5.6 1.6.1.2.1.3 0 .5-.1.2-.2.3-.3.4l-.4.5c-.1.2-.3.3-.1.6.2.4.9 1.3 1.9 2.1 1.2 1 2 1.3 2.3 1.5.3.1.5.1.6-.1l.6-.7c.2-.3.4-.2.6-.1l1.5.7c.2.1.4.2.4.3.1.2.1 1-.2 1.4-.4.4-1.3.9-1.8.9-.5 0-1.6-.1-3.2-1-1.9-1.1-3.2-2.7-3.5-3.2-.3-.5-1-1.4-1-2.6 0-1.3.6-1.9.8-2.1Z"
        fill="currentColor"
      />
    </svg>
  );
}
