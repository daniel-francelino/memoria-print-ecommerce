import { languageFromHeader, type Language } from "@/lib/shared/language";

export const MAINTENANCE_ENV = "MAINTENANCE_MODE";
export const MAINTENANCE_RETRY_AFTER_SECONDS = 3600;

const MAINTENANCE_ON_VALUES = ["true", "1", "on", "yes"];
const BYPASS_PATHS = ["/admin", "/api"];
const DEFAULT_LANGUAGE: Language = "pt";

export function isMaintenanceOn(value: string | undefined): boolean {
  return MAINTENANCE_ON_VALUES.includes((value ?? "").trim().toLowerCase());
}

export function servesMaintenance(
  value: string | undefined,
  pathname: string,
  handlerType: "router" | "serverFn",
): boolean {
  if (!isMaintenanceOn(value)) return false;
  if (handlerType === "serverFn") return false;
  return !BYPASS_PATHS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

type MaintenanceTexts = {
  title: string;
  heading: string;
  text: string;
  note: string;
  badge: string;
};

const TEXTS: Record<Language, MaintenanceTexts> = {
  pt: {
    title: "Memoria Print | Voltamos já",
    heading: "Estamos a preparar algo com carinho",
    text: "O site está em manutenção por pouco tempo. Estamos a cuidar de cada detalhe para que a tua visita seja ainda melhor.",
    note: "volta daqui a pouco",
    badge: "Em manutenção",
  },
  en: {
    title: "Memoria Print | Back soon",
    heading: "We are preparing something with care",
    text: "The site is down for a short while. We are looking after every detail so your next visit is even better.",
    note: "back in a little while",
    badge: "Under maintenance",
  },
  es: {
    title: "Memoria Print | Volvemos pronto",
    heading: "Estamos preparando algo con cariño",
    text: "El sitio está en mantenimiento por poco tiempo. Cuidamos cada detalle para que tu próxima visita sea aún mejor.",
    note: "volvemos en un ratito",
    badge: "En mantenimiento",
  },
};

const STYLES = `
      :root { --areia: #f5efe7; --areia-clara: #fbf7f0; --areia-escura: #ede3d3; --tinta: #46301f; --tinta-suave: #7a5c42; --terracota: #d9412e; --terracota-escura: #b83623; --amarelo: #e8a323; --argila: #b56d2a; --cacto: #587a3c; --azul: #3e6fb6; --borda: #e4d8c6; }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 1.5rem; background: var(--areia); color: var(--tinta); font: 16px/1.6 "DM Sans", system-ui, -apple-system, sans-serif; overflow-x: hidden; }
      main { width: 100%; max-width: 64rem; display: grid; grid-template-columns: 1fr; gap: 2.5rem; align-items: center; justify-items: center; text-align: center; }
      .art { position: relative; width: min(18rem, 70vw); }
      .frame { display: block; width: 100%; height: auto; transform: rotate(-3deg); filter: drop-shadow(0 18px 24px rgba(70, 48, 31, 0.18)); animation: float 6s ease-in-out infinite; }
      .note { position: absolute; right: -0.5rem; bottom: -1.25rem; transform: rotate(4deg); font: 600 1.6rem/1 "Caveat", cursive; color: var(--terracota-escura); background: var(--areia-clara); border: 1px solid var(--borda); border-radius: 0.75rem; padding: 0.4rem 0.8rem; }
      .badge { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.3rem 0.85rem; border: 1px solid var(--borda); border-radius: 999px; background: var(--areia-clara); color: var(--tinta-suave); font-size: 0.78rem; letter-spacing: 0.12em; text-transform: uppercase; }
      .dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--amarelo); animation: pulse 2s ease-in-out infinite; }
      h1 { margin: 1.25rem 0 0.75rem; font: 600 clamp(1.9rem, 5vw, 3rem)/1.15 "Playfair Display", Georgia, serif; letter-spacing: -0.01em; }
      p { margin: 0 auto; max-width: 30rem; color: var(--tinta-suave); }
      .brand { margin-top: 2rem; font: 600 1.05rem "Playfair Display", Georgia, serif; color: var(--terracota-escura); letter-spacing: 0.08em; text-transform: uppercase; }
      .rule { display: flex; gap: 0.4rem; justify-content: center; margin-top: 1rem; }
      .rule i { width: 1.6rem; height: 0.25rem; border-radius: 999px; }
      @keyframes float { 0%, 100% { transform: rotate(-3deg) translateY(0); } 50% { transform: rotate(-2deg) translateY(-8px); } }
      @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
      @media (min-width: 52rem) { main { grid-template-columns: 1fr 1fr; text-align: left; justify-items: stretch; } .art { justify-self: center; } p { margin: 0; } .rule { justify-content: flex-start; } }
      @media (prefers-reduced-motion: reduce) { .frame, .dot { animation: none; } }
`;

const ILLUSTRATION = `
        <svg class="frame" viewBox="0 0 240 300" role="img" aria-hidden="true">
          <rect x="6" y="6" width="228" height="288" rx="6" fill="#b56d2a"/>
          <rect x="16" y="16" width="208" height="268" rx="2" fill="#fbf7f0"/>
          <rect x="30" y="30" width="180" height="240" fill="#ede3d3"/>
          <circle cx="150" cy="104" r="34" fill="#e8a323"/>
          <path d="M30 210 Q 90 150 150 196 T 210 176 V270 H30 Z" fill="#d9412e"/>
          <path d="M30 236 Q 80 198 130 228 T 210 214 V270 H30 Z" fill="#b83623"/>
          <g fill="#587a3c">
            <rect x="72" y="150" width="14" height="86" rx="7"/>
            <path d="M72 186 h-14 a8 8 0 0 1 -8 -8 v-18 a7 7 0 0 1 14 0 v12 h8 z"/>
            <path d="M86 176 h14 a8 8 0 0 0 8 -8 v-24 a7 7 0 0 0 -14 0 v18 h-8 z"/>
          </g>
          <rect x="30" y="256" width="180" height="14" fill="#3e6fb6"/>
        </svg>`;

export function renderMaintenancePage(acceptLanguage: string | null | undefined): string {
  const language = languageFromHeader(acceptLanguage) ?? DEFAULT_LANGUAGE;
  const t = TEXTS[language];
  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <title>${t.title}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#f5efe7" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500..700&family=DM+Sans:wght@400..600&family=Caveat:wght@600&display=swap" />
    <style>${STYLES}    </style>
  </head>
  <body>
    <main>
      <div class="art">${ILLUSTRATION}
        <span class="note">${t.note}</span>
      </div>
      <section>
        <span class="badge"><span class="dot"></span>${t.badge}</span>
        <h1>${t.heading}</h1>
        <p>${t.text}</p>
        <div class="brand">Memoria Print</div>
        <div class="rule"><i style="background:#d9412e"></i><i style="background:#e8a323"></i><i style="background:#587a3c"></i><i style="background:#3e6fb6"></i></div>
      </section>
    </main>
  </body>
</html>`;
}
