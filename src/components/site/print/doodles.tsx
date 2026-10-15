/* ---------- Doodles: the brand's visual vocabulary ---------- */

export function DoodleWave({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3 14 C 14 4, 26 22, 40 12 S 66 4, 80 14 S 106 20, 117 10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DoodleStar({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 2.5 L14 9.5 L21 12 L14 14.5 L12 21.5 L10 14.5 L3 12 L10 9.5 Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function DoodleSun({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 24c1.6-1.4 3.6.4 2.8 2.2-1 2.2-4.2 1.8-5.2-.4-1.3-3 1.4-6 4.7-5.4 3.9.7 5.2 5.4 2.8 8.4-2.9 3.6-8.7 2.8-11-1.2-2.7-4.8.6-10.6 6.1-11.2"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <line
          key={a}
          x1="24"
          y1="6"
          x2="24"
          y2="11"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          transform={`rotate(${a} 24 24)`}
        />
      ))}
    </svg>
  );
}

export function DoodleCactus({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 42V12 M24 26c-6 0-9-3-9-8 M24 30c6 0 9-3 9-8 M20 42h8"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path d="M20 17v2 M28 21v2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function DoodleVase({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M19 6h10l-1.4 4.6c4 1.8 5.9 5.2 5.9 9.9 0 6.5-4 10.5-9.5 10.5S13.5 27 13.5 20.5c0-4.7 1.9-8.1 5.9-9.9L19 6Z"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M18 20c2-1.6 4-1.6 6 0s4 1.6 6 0"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DoodleLeaf({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 42C16 28 24 14 38 8"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M22 28c-4-1-7-4-8-8 4 0 7 2 8 6 M26 20c-1-4 0-8 2-11 2 3 2 7 0 10 M30 16c3-2 7-2 10 0-2 3-6 4-10 3"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DoodleDots({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      {[
        [8, 12],
        [24, 8],
        [40, 14],
        [14, 26],
        [32, 24],
        [22, 38],
        [38, 36],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" fill="currentColor" />
      ))}
    </svg>
  );
}
