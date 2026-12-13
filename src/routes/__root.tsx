import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { NavigationProgress } from "@/components/site/motion/navigation-progress";
import { PageTransition } from "@/components/site/motion/page-transition";
import appCss from "@/styles.css?url";
import { logError } from "@/lib/shared/logger";
import { shopLanguageOf } from "@/lib/site/shop/shop-head";
import { DEFAULT_SHOP_LANGUAGE } from "@/lib/site/shop/shop-texts";
import { UnsavedChangesProvider } from "@/components/shared/admin/unsaved-changes-provider";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A página que você procura não existe ou mudou de endereço.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  logError(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo deu errado do nosso lado. Tente atualizar ou volte ao início.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar de novo
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para o início
          </a>
        </div>
      </div>
    </div>
  );
}

const FONTS_LINK_ID = "site-fonts";
const FONTS_PENDING_MEDIA = "print";
const FONTS_ACTIVE_MEDIA = "all";
const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=DM+Sans:ital,opsz,wght@0,9..40,100..1000;1,9..40,100..1000&family=Caveat:wght@400..700&display=swap";
const FONTS_ACTIVATE_SCRIPT = `(function(){var l=document.getElementById("${FONTS_LINK_ID}");if(!l)return;function a(){l.media="${FONTS_ACTIVE_MEDIA}"}if(l.sheet){a()}else{l.addEventListener("load",a)}})();`;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      // eslint-disable-next-line no-restricted-syntax -- a meta tag cannot use a CSS variable: this is --areia
      { name: "theme-color", content: "#f5efe7" },
      { name: "format-detection", content: "telephone=no" },
      { title: "Memoria Print: Arte mural nascida de memórias" },
      {
        name: "description",
        content:
          "Prints decorativos inspirados na luz do litoral nordestino, no deserto e no artesanal brasileiro. Não para decorar. Para pertencer.",
      },
      { name: "author", content: "Memoria Print" },
      { property: "og:title", content: "Memoria Print: Arte mural nascida de memórias" },
      {
        property: "og:description",
        content:
          "Prints decorativos inspirados na luz do litoral nordestino, no deserto e no artesanal brasileiro. Não para decorar. Para pertencer.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Memoria Print" },
      { property: "og:locale", content: "pt_PT" },
      { property: "og:locale:alternate", content: "en_US" },
      { property: "og:locale:alternate", content: "es_ES" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        id: FONTS_LINK_ID,
        rel: "stylesheet",
        href: FONTS_HREF,
        media: FONTS_PENDING_MEDIA,
      },
    ],
    scripts: [{ children: FONTS_ACTIVATE_SCRIPT }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const language = useRouterState({ select: (state) => shopLanguageOf(state.matches) });
  return (
    <html lang={language ?? DEFAULT_SHOP_LANGUAGE}>
      <head>
        <HeadContent />
        <noscript>
          <link rel="stylesheet" href={FONTS_HREF} />
        </noscript>
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isBackoffice = pathname === "/admin" || pathname.startsWith("/admin/");

  return (
    <QueryClientProvider client={queryClient}>
      <UnsavedChangesProvider>
        {isBackoffice ? (
          <Outlet />
        ) : (
          <>
            <NavigationProgress />
            <PageTransition pathname={pathname}>
              <Outlet />
            </PageTransition>
          </>
        )}
      </UnsavedChangesProvider>
    </QueryClientProvider>
  );
}
