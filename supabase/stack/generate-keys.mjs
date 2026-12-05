import { createHmac } from "node:crypto";

export const JWT_SECRET = "memoria-print-stack-only-jwt-secret-not-for-production-0123456789";

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function signJwt(payload, secret = JWT_SECRET) {
  const head = encode({ alg: "HS256", typ: "JWT" });
  const body = encode(payload);
  const signature = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${signature}`;
}

const claims = { iss: "supabase-stack", iat: 1577836800, exp: 4102444800 };
export const ANON_KEY = signJwt({ ...claims, role: "anon" });
export const SERVICE_ROLE_KEY = signJwt({ ...claims, role: "service_role" });

if (process.argv[1]?.endsWith("generate-keys.mjs")) {
  console.log(`JWT_SECRET=${JWT_SECRET}`);
  console.log(`ANON_KEY=${ANON_KEY}`);
  console.log(`SERVICE_ROLE_KEY=${SERVICE_ROLE_KEY}`);
}
