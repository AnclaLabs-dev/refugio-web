import { apiFetch } from "./api";
import type {
  LookupAliasResponse,
  PublicProfile,
  TransferRequest,
  TransferResult,
} from "../types/transfer";

const ALIAS_PATTERN = /^[a-z0-9]+(\.[a-z0-9]+)*$/;

export function normalizeAlias(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateAliasFormat(raw: string): string | null {
  const alias = normalizeAlias(raw);

  if (!alias) {
    return "Ingresá el alias de la cuenta de Refugio destinataria.";
  }

  if (alias.length < 3) {
    return "El alias debe tener al menos 3 caracteres.";
  }

  if (alias.length > 30) {
    return "El alias no puede superar los 30 caracteres.";
  }

  if (!ALIAS_PATTERN.test(alias)) {
    return "El alias solo admite letras, números y puntos (sin espacios ni puntos al inicio, al final o seguidos).";
  }

  return null;
}

/**
 * Consulta si existe un usuario de Refugio registrado con el alias ingresado.
 */
export async function lookupAlias(
  alias: string,
  signal?: AbortSignal,
): Promise<PublicProfile> {
  const normalized = normalizeAlias(alias);
  const data = await apiFetch<LookupAliasResponse>(
    `/aliases/${encodeURIComponent(normalized)}`,
    { signal },
  );

  return data.profile;
}

/**
 * Envía una transferencia a otra cuenta de Refugio por alias.
 * Requiere una idempotency_key fija por intento para evitar duplicados en reintentos.
 */
export async function createTransfer(
  params: TransferRequest,
  signal?: AbortSignal,
): Promise<TransferResult> {
  return apiFetch<TransferResult>("/transfers", {
    method: "POST",
    body: JSON.stringify({
      to_alias: normalizeAlias(params.to_alias),
      currency: params.currency,
      amount: params.amount,
      idempotency_key: params.idempotency_key,
    }),
    signal,
  });
}
