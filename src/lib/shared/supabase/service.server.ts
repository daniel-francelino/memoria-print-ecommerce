import { createClient } from "@supabase/supabase-js";
import { logError } from "@/lib/shared/logger";

export const ServiceRpc = {
  PaymentsRecordGateway: "payments_record_gateway",
  GatewayEventProcess: "gateway_event_process",
  PaymentSessionCreate: "payment_session_create",
  JobsClaim: "jobs_claim",
  JobsComplete: "jobs_complete",
  JobsFail: "jobs_fail",
  JobsEnqueue: "jobs_enqueue",
} as const;

export type ServiceRpcName = (typeof ServiceRpc)[keyof typeof ServiceRpc];

export type ServiceRpcArgs = Record<string, unknown>;

export const ServiceRpcErrorCode = {
  NotAllowed: "service_rpc_not_allowed",
  Unavailable: "service_unavailable",
  Failed: "service_rpc_failed",
  InvalidResponse: "service_rpc_invalid_response",
} as const;

export type ServiceRpcErrorCodeValue =
  (typeof ServiceRpcErrorCode)[keyof typeof ServiceRpcErrorCode];

export class ServiceRpcError extends Error {
  readonly code: ServiceRpcErrorCodeValue;
  readonly pgCode: string | null;

  constructor(
    code: ServiceRpcErrorCodeValue,
    message: string = code,
    pgCode: string | null = null,
  ) {
    super(message);
    this.name = "ServiceRpcError";
    this.code = code;
    this.pgCode = pgCode;
  }
}

export const SERVICE_ROLE_KEY_ENV = "SUPABASE_SERVICE_ROLE_KEY";
export const SERVICE_URL_ENV = "SUPABASE_URL";
export const SERVICE_URL_FALLBACK_ENV = "VITE_SUPABASE_URL";

export type ServiceRpcClient = {
  rpc: (
    name: string,
    args: ServiceRpcArgs,
  ) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

export type ServiceClientConfig = { url: string; key: string };

export type ServiceRpcDeps = {
  readEnv: (name: string) => string | undefined;
  createClient: (config: ServiceClientConfig) => ServiceRpcClient;
};

export type ServiceRpcParser<T> = { parse: (data: unknown) => T };

type ServiceRpcCall = {
  (name: ServiceRpcName, args?: ServiceRpcArgs): Promise<unknown>;
  <T>(name: ServiceRpcName, args: ServiceRpcArgs, parser: ServiceRpcParser<T>): Promise<T>;
};

const allowedNames: ReadonlySet<string> = new Set(Object.values(ServiceRpc));

export const isServiceRpcName = (name: unknown): name is ServiceRpcName =>
  typeof name === "string" && allowedNames.has(name);

const REDACTED = "[redacted]";

const redact = (text: string, secret: string) =>
  secret === "" ? text : text.split(secret).join(REDACTED);

const LOG_TAG = "service_rpc";

export const createServiceRpc = (deps: ServiceRpcDeps) => {
  let client: ServiceRpcClient | null = null;
  let key = "";

  const resolveClient = (): ServiceRpcClient => {
    if (client) return client;
    const url = deps.readEnv(SERVICE_URL_ENV) ?? deps.readEnv(SERVICE_URL_FALLBACK_ENV);
    const secret = deps.readEnv(SERVICE_ROLE_KEY_ENV);
    if (!url || !secret) {
      logError(LOG_TAG, ServiceRpcErrorCode.Unavailable);
      throw new ServiceRpcError(ServiceRpcErrorCode.Unavailable);
    }
    key = secret;
    try {
      client = deps.createClient({ url, key: secret });
    } catch {
      logError(LOG_TAG, ServiceRpcErrorCode.Unavailable);
      throw new ServiceRpcError(ServiceRpcErrorCode.Unavailable);
    }
    return client;
  };

  async function call(
    name: ServiceRpcName,
    args: ServiceRpcArgs = {},
    parser?: ServiceRpcParser<unknown>,
  ): Promise<unknown> {
    if (!isServiceRpcName(name)) throw new ServiceRpcError(ServiceRpcErrorCode.NotAllowed);
    const active = resolveClient();
    let result: Awaited<ReturnType<ServiceRpcClient["rpc"]>>;
    try {
      result = await active.rpc(name, args);
    } catch {
      logError(LOG_TAG, ServiceRpcErrorCode.Failed);
      throw new ServiceRpcError(ServiceRpcErrorCode.Failed);
    }
    if (result.error) {
      throw new ServiceRpcError(
        ServiceRpcErrorCode.Failed,
        redact(result.error.message, key) || ServiceRpcErrorCode.Failed,
        result.error.code ?? null,
      );
    }
    if (!parser) return result.data;
    try {
      return parser.parse(result.data);
    } catch {
      throw new ServiceRpcError(ServiceRpcErrorCode.InvalidResponse);
    }
  }

  return call as ServiceRpcCall;
};

export const readProcessEnv = (name: string): string | undefined => {
  const value = typeof process !== "undefined" ? process.env[name] : undefined;
  return value && value.trim() !== "" ? value.trim() : undefined;
};

export const serviceRpc = createServiceRpc({
  readEnv: readProcessEnv,
  createClient: ({ url, key }) =>
    createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
});
