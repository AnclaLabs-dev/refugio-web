import { apiFetch } from "./api";

export type RateType = "oficial" | "spot";

export interface Rate {
  pair: string;
  base: string;
  quote: string;
  rate_type: RateType;
  buy: string;
  sell: string;
  source: string;
  fetched_at: string;
  stale: boolean;
}

export interface RatesResponse {
  rates: Rate[];
  ttl_minutes: number;
}

export interface RateHistoryPoint {
  date: string; // YYYY-MM-DD
  buy: string;
  sell: string;
  source: string;
}

export interface RateHistoryResponse {
  pair: string;
  base: string;
  quote: string;
  rate_type: RateType;
  from: string;
  to: string;
  history: RateHistoryPoint[];
}

export interface GetRateHistoryParams {
  base: string;
  quote: string;
  days?: 30 | 90 | 180;
  from?: string;
  to?: string;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Obtiene las cotizaciones actuales con caché del backend.
 * Es un endpoint público (no requiere autenticación).
 */
export async function getRates(signal?: AbortSignal): Promise<RatesResponse> {
  return apiFetch<RatesResponse>("/rates", {
    requiresAuth: false,
    signal,
  });
}

/**
 * Obtiene el historial de cotizaciones para un par y rango de días.
 * Es un endpoint público (no requiere autenticación).
 */
export async function getRateHistory(
  params: GetRateHistoryParams,
  signal?: AbortSignal
): Promise<RateHistoryResponse> {
  const query = new URLSearchParams({
    base: params.base.toUpperCase(),
    quote: params.quote.toUpperCase(),
  });

  const now = new Date();
  const to = params.to || formatDate(now);
  query.set("to", to);

  if (params.from) {
    query.set("from", params.from);
  } else if (params.days) {
    const fromDate = new Date(Date.now() - params.days * 24 * 60 * 60 * 1000);
    query.set("from", formatDate(fromDate));
  }

  return apiFetch<RateHistoryResponse>(`/rates/history?${query.toString()}`, {
    requiresAuth: false,
    signal,
  });
}
