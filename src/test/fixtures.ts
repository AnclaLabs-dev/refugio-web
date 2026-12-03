import type {
  CreateExchangeParams,
  ExchangeQuote,
  ExchangeResult,
} from "../services/exchange";
import type {
  ActiveSavingsGoal,
  GoalsResponse,
} from "../services/goals";
import type { HistoryTransaction } from "../services/history";
import type { Rate, RateHistoryPoint } from "../services/rates";
import type { WalletSummary } from "../services/summary";
import type { BackendUser } from "../services/user";
import type { DepositResult, WalletBalance } from "../services/wallet";
import type { PublicProfile, TransferResult } from "../types/transfer";

export const TEST_USER_ID = "test-user";

export const PENDING_EXCHANGE_KEY =
  `refugio:pending-exchange:${TEST_USER_ID}`;
export const PENDING_TRANSFER_KEY =
  `refugio:pending-transfer:${TEST_USER_ID}`;
export const PENDING_DEPOSIT_KEY =
  `refugio:pending-deposit:${TEST_USER_ID}`;

export const walletBalances: WalletBalance[] = [
  {
    currency_code: "ARS",
    name: "Peso argentino",
    type: "fiat",
    decimals: 2,
    amount: "100000.00",
    updated_at: "2026-11-30T12:00:00.000Z",
  },
  {
    currency_code: "USD",
    name: "Dólar estadounidense",
    type: "fiat",
    decimals: 2,
    amount: "100.00",
    updated_at: "2026-11-30T12:00:00.000Z",
  },
  {
    currency_code: "USDT",
    name: "Tether",
    type: "crypto",
    decimals: 6,
    amount: "50.000000",
    updated_at: "2026-11-30T12:00:00.000Z",
  },
  {
    currency_code: "BTC",
    name: "Bitcoin",
    type: "crypto",
    decimals: 8,
    amount: "0.01000000",
    updated_at: "2026-11-30T12:00:00.000Z",
  },
];

export function walletResponse() {
  return {
    wallet: {
      id: "wallet-test",
      balances: walletBalances.map((balance) => ({
        ...balance,
      })),
    },
  };
}

export function makeQuote(
  overrides: Partial<ExchangeQuote> = {},
): ExchangeQuote {
  return {
    from_currency: "ARS",
    from_amount: "1000",
    to_currency: "USDT",
    to_amount: "0.600000",
    rate: "0.0006",
    mid_to_amount: "0.612000",
    spread: "0.02",
    type: "BUY",
    rate_type: "SPOT",
    rate_source: "proveedor-test",
    rate_fetched_at: "2026-11-30T12:00:00.000Z",
    stale: false,
    ...overrides,
  };
}

const currencyRank: Record<CreateExchangeParams["from"], number> = {
  ARS: 0,
  USD: 1,
  USDT: 2,
  BTC: 2,
};

function classifyExchangeType(
  from: CreateExchangeParams["from"],
  to: CreateExchangeParams["to"],
): "BUY" | "SELL" | "EXCHANGE" {
  const diff = currencyRank[to] - currencyRank[from];
  if (diff > 0) return "BUY";
  if (diff < 0) return "SELL";
  return "EXCHANGE";
}

export function makeExchangeResult(
  operation: CreateExchangeParams,
): ExchangeResult {
  return {
    replayed: false,
    exchange: {
      id: "exchange-test",
      type: classifyExchangeType(operation.from, operation.to),
      from_currency: operation.from,
      from_amount: operation.amount,
      from_balance_after: "90.00",
      to_currency: operation.to,
      to_amount: "0.600000",
      to_balance_after: "50.600000",
      rate: "0.0006",
      rate_type: "SPOT",
      rate_side: null,
      spread: "0.02",
      rate_source: "proveedor-test",
      rate_fetched_at: "2026-11-30T12:00:00.000Z",
      idempotency_key: operation.idempotency_key,
      created_at: "2026-11-30T12:01:00.000Z",
    },
  };
}

export function makeGoal(
  overrides: Partial<ActiveSavingsGoal> = {},
): ActiveSavingsGoal {
  return {
    id: "5c2a1e7f-8b3d-4f6a-9c1e-2d4b6a8f0e13",
    name: "Fondo de emergencia",
    target_usd: "1000.00",
    is_active: true,
    created_at: "2026-11-30T12:00:00.000Z",
    progress: null,
    ...overrides,
  };
}

export function goalsResponse(
  active: ActiveSavingsGoal | null = null,
): GoalsResponse {
  return {
    active,
    history: [],
  };
}

export function summaryResponse(): {
  summary: WalletSummary;
} {
  return {
    summary: {
      total_usd: "920.00",
      total_ars: "1472000.00",
      valued_at: "2026-11-30T12:00:00.000Z",
      stale: false,
      composition: [
        {
          currency: "ARS",
          name: "Peso argentino",
          type: "fiat",
          amount: "1000000.00",
          value_usd: "625.00",
          value_ars: "1000000.00",
          percent: "67.93",
        },
        {
          currency: "USD",
          name: "Dólar estadounidense",
          type: "fiat",
          amount: "100.00",
          value_usd: "100.00",
          value_ars: "160000.00",
          percent: "10.87",
        },
        {
          currency: "USDT",
          name: "Tether",
          type: "crypto",
          amount: "200.000000",
          value_usd: "195.00",
          value_ars: "312000.00",
          percent: "21.20",
        },
        {
          currency: "BTC",
          name: "Bitcoin",
          type: "crypto",
          amount: "0.00000000",
          value_usd: "0.00",
          value_ars: "0.00",
          percent: "0.00",
        },
      ],
    },
  };
}

export function makeBackendUser(
  overrides: Partial<BackendUser> = {},
): BackendUser {
  return {
    id: "user-db-1",
    firebase_uid: TEST_USER_ID,
    email: "test@example.com",
    name: "Usuario de prueba",
    alias: "usuario.refugio",
    alias_updated_at: null,
    created_at: "2026-01-15T12:00:00.000Z",
    ...overrides,
  };
}

export function makePublicProfile(
  overrides: Partial<PublicProfile> = {},
): PublicProfile {
  return {
    name: "Ana García",
    alias: "ana.refugio",
    ...overrides,
  };
}

export function makeTransferResult(
  overrides: Partial<TransferResult["transfer"]> = {},
  replayed = false,
): TransferResult {
  return {
    replayed,
    transfer: {
      id: "transfer-tx-12345678",
      direction: "sent",
      currency: "ARS",
      amount: "10000",
      balance_after: "90000.00",
      counterparty: makePublicProfile(),
      idempotency_key: "transfer-key-12345678",
      created_at: "2026-12-01T14:30:00.000Z",
      ...overrides,
    },
  };
}

export function makeDepositResult(
  overrides: Partial<DepositResult["deposit"]> = {},
  replayed = false,
): DepositResult {
  return {
    replayed,
    deposit: {
      id: "deposit-tx-12345678",
      type: "DEPOSIT",
      currency: "ARS",
      amount: "100000",
      balance_after: "200000.00",
      idempotency_key: "deposit-key-12345678",
      email_status: "PENDING",
      created_at: "2026-12-01T14:30:00.000Z",
      ...overrides,
    },
  };
}

export function makeTransaction(
  overrides: Partial<HistoryTransaction> = {},
): HistoryTransaction {
  return {
    id: "tx-001",
    type: "DEPOSIT",
    direction: null,
    from: null,
    to: {
      currency: "ARS",
      amount: "50000.00",
      balance_after: "150000.00",
    },
    rate: null,
    rate_source: null,
    rate_fetched_at: null,
    email_status: "SENT",
    counterparty: null,
    created_at: "2026-12-01T15:00:00.000Z",
    ...overrides,
  };
}

export function makeRates(): Rate[] {
  return [
    {
      pair: "USD/ARS",
      base: "USD",
      quote: "ARS",
      rate_type: "oficial",
      buy: "1150.00",
      sell: "1190.00",
      source: "DolarApi",
      fetched_at: new Date(Date.now() - 2 * 60_000).toISOString(),
      stale: false,
    },
    {
      pair: "BTC/USD",
      base: "BTC",
      quote: "USD",
      rate_type: "spot",
      buy: "95000.00",
      sell: "96000.00",
      source: "CoinGecko",
      fetched_at: new Date(Date.now() - 3 * 60_000).toISOString(),
      stale: false,
    },
    {
      pair: "USDT/USD",
      base: "USDT",
      quote: "USD",
      rate_type: "spot",
      buy: "0.9990",
      sell: "1.0010",
      source: "CoinGecko",
      fetched_at: new Date(Date.now() - 4 * 60_000).toISOString(),
      stale: false,
    },
  ];
}

export function makeRateHistory(
  points: Array<{ date: string; buy: string; sell: string; source?: string }>,
): RateHistoryPoint[] {
  return points.map((p) => ({
    date: p.date,
    buy: p.buy,
    sell: p.sell,
    source: p.source ?? "DolarApi",
  }));
}