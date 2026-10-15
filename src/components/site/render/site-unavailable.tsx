import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";

/**
 * What the site shows while there is no release to serve (nothing published yet, or it could not
 * be read). System text only: the site has no content of its own to show instead.
 */
export function SiteUnavailable() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-areia px-6 text-center text-tinta">
      <img src={logoMemoria} alt="Memoria Print" className="h-16 w-auto" />
      <p className="max-w-sm text-lg leading-relaxed text-tinta-suave">
        O site está em preparação. Volte daqui a pouco.
      </p>
    </main>
  );
}
