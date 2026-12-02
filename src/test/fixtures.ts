import type {
  CreateExchangeParams,
  ExchangeQuote,
  ExchangeResult,
} from "../services/exchange";
import type {
  ActiveSavingsGoal,
  GoalsResponse,
} from "../services/goals";
import type { WalletSummary } from "../services/summary";
import type { WalletBalance } from "../services/wallet";

export const TEST_USER_ID = "test-user";

export const PENDING_EXCHANGE_KEY =
  `refugio:pending-exchange:${TEST_USER_ID}`;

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