import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, type Result } from "@/lib/shared/server-utils";

import { PostalKind, postalDigits, postalKindOf, type PostalAddress } from "./postal-code";

const lookupSchema = z.object({ postalCode: z.string().trim().max(12) });

const NOT_FOUND = "Não encontramos este código postal. Preencha o endereço à mão.";
const UNAVAILABLE = "Não foi possível consultar o código postal agora. Preencha o endereço à mão.";

/** Free public services: ViaCEP (Brazil) and geoapi.pt (Portugal). Neither needs a key. */
const VIACEP = "https://viacep.com.br/ws";
const GEOAPI_PT = "https://json.geoapi.pt/cp";
const TIMEOUT_MS = 5000;

const getJson = async (url: string): Promise<unknown | null> => {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // A code that does not exist is a 200 with an error body (ViaCEP) or a 404 (geoapi.pt).
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error(`postal lookup answered ${response.status}`);
  return response.json();
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

async function lookupBrazil(digits: string): Promise<PostalAddress | null> {
  const body = (await getJson(`${VIACEP}/${digits}/json/`)) as Record<string, unknown> | null;
  if (!body || body["erro"]) return null;
  const city = text(body["localidade"]);
  const state = text(body["uf"]);
  return {
    street: text(body["logradouro"]),
    city: state ? `${city} - ${state}` : city,
    country: "Brasil",
  };
}

async function lookupPortugal(digits: string): Promise<PostalAddress | null> {
  const code = `${digits.slice(0, 4)}-${digits.slice(4)}`;
  const body = (await getJson(`${GEOAPI_PT}/${code}`)) as Record<string, unknown> | null;
  if (!body || body["erro"]) return null;
  const parts = Array.isArray(body["partes"]) ? (body["partes"] as Record<string, unknown>[]) : [];
  return {
    street: text(parts[0]?.["Artéria"]),
    city: text(body["Localidade"]) || text(body["Concelho"]),
    country: "Portugal",
  };
}

/** Street, city and country for a CEP or a Portuguese postal code, to save typing a new address. */
export const lookupPostalCode = createServerFn({ method: "GET" })
  .validator(lookupSchema)
  .handler(async ({ data }): Promise<Result<{ address: PostalAddress }>> => {
    const caller = await requireActionServer(["customers.create", "customers.update"]);
    if (!caller) return denied;

    const kind = postalKindOf(data.postalCode);
    if (!kind) return { ok: false, message: "Informe o código postal completo." };
    const digits = postalDigits(data.postalCode);

    try {
      const address =
        kind === PostalKind.Brazil ? await lookupBrazil(digits) : await lookupPortugal(digits);
      return address ? { ok: true, address } : { ok: false, message: NOT_FOUND };
    } catch (error) {
      console.error("[address] postal lookup failed:", error);
      return { ok: false, message: UNAVAILABLE };
    }
  });
