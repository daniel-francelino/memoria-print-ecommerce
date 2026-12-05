import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type PluginOption, type UserConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

const ENV_PREFIX = "VITE_";
const DEV_HOST = "::";
const DEV_PORT = 8080;
const NITRO_DEFAULT_PRESET = "cloudflare-module";
const WATCH_STABILITY_MS = 1000;
const WATCH_POLL_MS = 100;
const DEDUPED_PACKAGES = [
  "react",
  "react-dom",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "@tanstack/react-query",
  "@tanstack/query-core",
];
const PREBUNDLED_PACKAGES = [
  "react",
  "react-dom",
  "react-dom/client",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
];

const loadNitro = async (): Promise<PluginOption> => {
  const { nitro } = await import("nitro/vite");
  return nitro({ defaultPreset: NITRO_DEFAULT_PRESET });
};

export default defineConfig(async ({ command, mode }) => {
  const envDefine = Object.fromEntries(
    Object.entries(loadEnv(mode, process.cwd(), ENV_PREFIX)).map(([key, value]) => [
      `import.meta.env.${key}`,
      JSON.stringify(value),
    ]),
  );
  const config: UserConfig = {
    define: envDefine,
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: DEDUPED_PACKAGES,
    },
    optimizeDeps: {
      include: PREBUNDLED_PACKAGES,
      ignoreOutdatedRequests: true,
    },
    server: {
      host: DEV_HOST,
      port: DEV_PORT,
      watch: {
        awaitWriteFinish: {
          stabilityThreshold: WATCH_STABILITY_MS,
          pollInterval: WATCH_POLL_MS,
        },
      },
    },
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      tanstackStart({
        importProtection: {
          behavior: "error",
          client: { files: ["**/server/**"], specifiers: ["server-only"] },
        },
        server: { entry: "server" },
      }),
      command === "build" ? await loadNitro() : null,
      viteReact(),
    ],
  };
  return config;
});
