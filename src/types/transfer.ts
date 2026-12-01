export type TransferCurrency = "ARS" | "USD" | "USDT" | "BTC";

export const TRANSFER_CURRENCIES: readonly TransferCurrency[] = [
  "ARS",
  "USD",
  "USDT",
  "BTC",
] as const;

export interface TransferCurrencyMeta {
  code: TransferCurrency;
  name: string;
  type: "fiat" | "crypto";
  decimals: number;
  dailyLimit?: number;
}

export const TRANSFER_CURRENCY_META: Record<
  TransferCurrency,
  TransferCurrencyMeta
> = {
  ARS: {
    code: "ARS",
    name: "Peso argentino",
    type: "fiat",
    decimals: 2,
    dailyLimit: 100_000_000,
  },
  USD: {
    code: "USD",
    name: "Dólar estadounidense",
    type: "fiat",
    decimals: 2,
    dailyLimit: 100_000,
  },
  USDT: {
    code: "USDT",
    name: "Tether",
    type: "crypto",
    decimals: 6,
  },
  BTC: {
    code: "BTC",
    name: "Bitcoin",
    type: "crypto",
    decimals: 8,
  },
};

export interface PublicProfile {
  name: string | null;
  alias: string;
}

export interface LookupAliasResponse {
  profile: PublicProfile;
}

export interface TransferRequest {
  to_alias: string;
  currency: TransferCurrency;
  amount: string;
  idempotency_key: string;
}

export interface Transfer {
  id: string;
  direction: "sent";
  currency: TransferCurrency;
  amount: string;
  balance_after: string;
  counterparty: PublicProfile;
  idempotency_key: string;
  created_at: string;
}

export interface TransferResult {
  transfer: Transfer;
  replayed: boolean;
}
