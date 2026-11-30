import { apiFetch } from "./api";

export type TransactionType = "DEPOSIT" | "BUY" | "SELL" | "EXCHANGE" | "TRANSFER";
export type EmailStatus = "PENDING" | "SENT" | "FAILED";

export interface MovementSide {
  currency: string;
  amount: string;
  balance_after: string;
}

export interface Counterparty {
  name: string | null;
  alias: string;
}

export interface HistoryTransaction {
  id: string;
  type: TransactionType;
  direction: "sent" | "received" | null;
  from: MovementSide | null;
  to: MovementSide | null;
  rate: string | null;
  // Campos proyectados en el esquema de BD para cuando el backend los exponga en el endpoint:
  rate_source?: string | null;
  rate_fetched_at?: string | null;
  email_status?: EmailStatus | null;
  counterparty: Counterparty | null;
  created_at: string;
}

export interface HistoryFilters {
  types?: TransactionType[];
  currency?: "ARS" | "USD" | "USDT" | "BTC";
  direction?: "sent" | "received";
  flow?: "in" | "out";
  from?: string; // YYYY-MM-DD
  to?: string;   // YYYY-MM-DD
  limit?: number;
  cursor?: string;
}

export interface HistoryResponse {
  transactions: HistoryTransaction[];
  next_cursor: string | null;
}

export async function getTransactions(
  filters: HistoryFilters = {},
  signal?: AbortSignal
): Promise<HistoryResponse> {
  const params = new URLSearchParams();

  if (filters.types && filters.types.length > 0) {
    params.set("type", filters.types.join(","));
  }
  if (filters.currency) {
    params.set("currency", filters.currency);
  }
  if (filters.direction) {
    params.set("direction", filters.direction);
  }
  if (filters.flow) {
    params.set("flow", filters.flow);
  }
  if (filters.from) {
    params.set("from", filters.from);
  }
  if (filters.to) {
    params.set("to", filters.to);
  }
  if (filters.limit) {
    params.set("limit", String(filters.limit));
  }
  if (filters.cursor) {
    params.set("cursor", filters.cursor);
  }

  const queryString = params.toString();
  const endpoint = `/wallet/transactions${queryString ? `?${queryString}` : ""}`;

  return apiFetch<HistoryResponse>(endpoint, { signal });
}
