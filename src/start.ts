import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";
import { renderErrorPage } from "./lib/shared/error-page";
import {
  MAINTENANCE_ENV,
  MAINTENANCE_RETRY_AFTER_SECONDS,
  renderMaintenancePage,
  servesMaintenance,
} from "./lib/shared/maintenance";
import { logError } from "@/lib/shared/logger";
import { isCountableRequest, recordRender } from "@/lib/site/shop/render-count.server";
import { isOversizedFormRequest } from "@/lib/site/support/support-body-limit";

const maintenanceMiddleware = createMiddleware().server(async ({ next, request, handlerType }) => {
  const pathname = new URL(request.url).pathname;
  if (!servesMaintenance(process.env[MAINTENANCE_ENV], pathname, handlerType)) return next();
  return new Response(renderMaintenancePage(request.headers.get("accept-language")), {
    status: 503,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": String(MAINTENANCE_RETRY_AFTER_SECONDS),
      "x-robots-tag": "noindex, nofollow",
    },
  });
});

const renderCountMiddleware = createMiddleware().server(
  async ({ next, request, handlerType, pathname }) => {
    if (!isCountableRequest(handlerType, request.method, pathname)) return next();
    const result = await next();
    recordRender(request, result.response);
    return result;
  },
);

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    logError(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

const TOO_LARGE_STATUS = 413;

const formSizeMiddleware = createMiddleware().server(async ({ next, request, handlerType }) => {
  if (
    handlerType === "serverFn" &&
    isOversizedFormRequest(
      request.headers.get("content-type"),
      request.headers.get("content-length"),
    )
  ) {
    return new Response(null, { status: TOO_LARGE_STATUS });
  }
  return next();
});

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [
    maintenanceMiddleware,
    renderCountMiddleware,
    errorMiddleware,
    formSizeMiddleware,
    csrfMiddleware,
  ],
}));
