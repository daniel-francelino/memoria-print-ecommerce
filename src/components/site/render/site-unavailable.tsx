import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";

export function SiteUnavailable() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-areia px-6 text-center text-tinta">
      <img src={logoMemoria} alt="Memoria Print" width={740} height={410} className="h-16 w-auto" />
      <p className="max-w-sm text-lg leading-relaxed text-tinta-suave">
        O site está em preparação. Volte daqui a pouco.
      </p>
    </main>
  );
}
