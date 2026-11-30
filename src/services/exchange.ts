import { apiFetch } from "./api";

export type TradeCurrency = "ARS" | "USD" | "USDT" | "BTC";

export interface ExchangeQuoteParams {
  from: TradeCurrency;
  to: TradeCurrency;
  amount: string;
}

export interface ExchangeQuote {
  from_currency: TradeCurrency;
  from_amount: string;
  to_currency: TradeCurrency;
  to_amount: string;
  rate: string;
  mid_to_amount: string;
  spread: string;
  type: string;
  rate_type: string;
  rate_source: string;
  rate_fetched_at: string;
  stale?: boolean;
}

interface ExchangeQuoteResponse {
  quote: ExchangeQuote;
}

export interface CreateExchangeParams extends ExchangeQuoteParams {
  idempotency_key: string;
}

export interface Exchange {
  id: string;
  type: string;
  from_currency: TradeCurrency;
  from_amount: string;
  from_balance_after: string;
  to_currency: TradeCurrency;
  to_amount: string;
  to_balance_after: string;
  rate: string;
  rate_type: string;
  rate_side: string | null;
  spread: string;
  rate_source: string;
  rate_fetched_at: string;
  idempotency_key: string;
  created_at: string;
}

export interface ExchangeResult {
  exchange: Exchange;
  replayed: boolean;
}

export async function getExchangeQuote(
  params: ExchangeQuoteParams,
  signal?: AbortSignal,
): Promise<ExchangeQuoteResponse> {
  return apiFetch<ExchangeQuoteResponse>("/exchange/quote", {
    method: "POST",
    body: JSON.stringify(params),
    signal,
  });
}

export async function createExchange(
  params: CreateExchangeParams,
): Promise<ExchangeResult> {
  // La clave la administra la pantalla: nunca generar otra al reintentar.
  return apiFetch<ExchangeResult>("/exchange", {
    method: "POST",
    body: JSON.stringify(params),
  });
}