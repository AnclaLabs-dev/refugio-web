import type { CreateExchangeParams, TradeCurrency } from "../services/exchange";
import type { DepositCurrency } from "../services/wallet";
import type { TransferCurrency } from "../types/transfer";

const ALL_CURRENCIES: readonly string[] = ["ARS", "USD", "USDT", "BTC"];
const DEPOSIT_CURRENCIES: readonly string[] = ["ARS", "USD"];
const ALIAS_PATTERN = /^[a-z0-9]+(\.[a-z0-9]+)*$/;

function isValidAmountString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d+(?:\.\d+)?$/.test(value) &&
    /[1-9]/.test(value)
  );
}

function isValidIdempotencyKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 8 &&
    value.length <= 64
  );
}

export function getPendingExchangeKey(userId: string | null): string | null {
  return userId ? `refugio:pending-exchange:${userId}` : null;
}

export function readPendingExchange(
  storageKey: string | null,
): CreateExchangeParams | null {
  if (!storageKey) return null;

  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;

    const data: unknown = JSON.parse(raw);

    if (
      !data ||
      typeof data !== "object" ||
      !("from" in data) ||
      !("to" in data) ||
      !("amount" in data) ||
      !("idempotency_key" in data) ||
      typeof data.from !== "string" ||
      typeof data.to !== "string" ||
      !ALL_CURRENCIES.includes(data.from) ||
      !ALL_CURRENCIES.includes(data.to) ||
      data.from === data.to ||
      !isValidAmountString(data.amount) ||
      !isValidIdempotencyKey(data.idempotency_key)
    ) {
      return null;
    }

    return {
      from: data.from as TradeCurrency,
      to: data.to as TradeCurrency,
      amount: data.amount,
      idempotency_key: data.idempotency_key,
    };
  } catch {
    return null;
  }
}

export function savePendingExchange(
  storageKey: string,
  operation: CreateExchangeParams,
): boolean {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(operation));
    return true;
  } catch {
    return false;
  }
}

export function removePendingItem(storageKey: string | null): void {
  if (!storageKey) return;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // El resultado del backend no depende de este borrado.
  }
}

export interface PendingTransferOperation {
  to_alias: string;
  recipient_name: string | null;
  currency: TransferCurrency;
  amount: string;
  idempotency_key: string;
}

export function getPendingTransferKey(userId: string | null): string | null {
  return userId ? `refugio:pending-transfer:${userId}` : null;
}

export function readPendingTransfer(
  storageKey: string | null,
): PendingTransferOperation | null {
  if (!storageKey) return null;

  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;

    const data: unknown = JSON.parse(raw);

    if (
      !data ||
      typeof data !== "object" ||
      !("to_alias" in data) ||
      !("currency" in data) ||
      !("amount" in data) ||
      !("idempotency_key" in data) ||
      typeof data.to_alias !== "string" ||
      data.to_alias.length < 3 ||
      data.to_alias.length > 30 ||
      !ALIAS_PATTERN.test(data.to_alias) ||
      typeof data.currency !== "string" ||
      !ALL_CURRENCIES.includes(data.currency) ||
      !isValidAmountString(data.amount) ||
      !isValidIdempotencyKey(data.idempotency_key)
    ) {
      return null;
    }

    const recipientName =
      "recipient_name" in data && typeof data.recipient_name === "string"
        ? data.recipient_name
        : null;

    return {
      to_alias: data.to_alias,
      recipient_name: recipientName,
      currency: data.currency as TransferCurrency,
      amount: data.amount,
      idempotency_key: data.idempotency_key,
    };
  } catch {
    return null;
  }
}

export function savePendingTransfer(
  storageKey: string,
  operation: PendingTransferOperation,
): boolean {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(operation));
    return true;
  } catch {
    return false;
  }
}

export interface PendingDepositOperation {
  currency: DepositCurrency;
  amount: string;
  idempotency_key: string;
}

export function getPendingDepositKey(userId: string | null): string | null {
  return userId ? `refugio:pending-deposit:${userId}` : null;
}

export function readPendingDeposit(
  storageKey: string | null,
): PendingDepositOperation | null {
  if (!storageKey) return null;

  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;

    const data: unknown = JSON.parse(raw);

    if (
      !data ||
      typeof data !== "object" ||
      !("currency" in data) ||
      !("amount" in data) ||
      !("idempotency_key" in data) ||
      typeof data.currency !== "string" ||
      !DEPOSIT_CURRENCIES.includes(data.currency) ||
      !isValidAmountString(data.amount) ||
      !isValidIdempotencyKey(data.idempotency_key)
    ) {
      return null;
    }

    return {
      currency: data.currency as DepositCurrency,
      amount: data.amount,
      idempotency_key: data.idempotency_key,
    };
  } catch {
    return null;
  }
}

export function savePendingDeposit(
  storageKey: string,
  operation: PendingDepositOperation,
): boolean {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(operation));
    return true;
  } catch {
    return false;
  }
}
