import type { TradeCurrency } from "../services/exchange";

interface OperationBalance {
  amount: string;
  decimals: number;
}

interface AmountValidation {
  normalizedAmount: string;
  error: string;
  isValid: boolean;
}

const currencyDecimals: Record<TradeCurrency, number> = {
  ARS: 2,
  USD: 2,
  USDT: 6,
  BTC: 8,
};

function exceedsBalance(
  amount: string,
  balance: string,
): boolean {
  const [amountInteger, amountFraction = ""] = amount.split(".");
  const [balanceInteger, balanceFraction = ""] = balance.split(".");

  const left = amountInteger.replace(/^0+(?=\d)/, "");
  const right = balanceInteger.replace(/^0+(?=\d)/, "");

  if (left.length !== right.length) {
    return left.length > right.length;
  }

  if (left !== right) {
    return left > right;
  }

  const decimals = Math.max(
    amountFraction.length,
    balanceFraction.length,
  );

  return (
    amountFraction.padEnd(decimals, "0") >
    balanceFraction.padEnd(decimals, "0")
  );
}

export function validateOperationAmount(
  value: string,
  currency: TradeCurrency,
  balance?: OperationBalance,
): AmountValidation {
  const normalizedAmount = value.trim().replace(",", ".");

  if (!normalizedAmount) {
    return {
      normalizedAmount,
      error: "",
      isValid: false,
    };
  }

  if (!/^\d+(?:\.\d+)?$/.test(normalizedAmount)) {
    return {
      normalizedAmount,
      error:
        "Ingresá un monto válido, sin separadores de miles. Podés usar coma o punto decimal.",
      isValid: false,
    };
  }

  if (!/[1-9]/.test(normalizedAmount)) {
    return {
      normalizedAmount,
      error: "El monto debe ser mayor que cero.",
      isValid: false,
    };
  }

  const decimals = normalizedAmount.split(".")[1]?.length ?? 0;
  const maxDecimals = balance?.decimals ?? currencyDecimals[currency];

  if (decimals > maxDecimals) {
    return {
      normalizedAmount,
      error: `${currency} admite hasta ${maxDecimals} decimales.`,
      isValid: false,
    };
  }

  if (!balance) {
    return {
      normalizedAmount,
      error: "",
      isValid: false,
    };
  }

  if (!/^\d+(?:\.\d+)?$/.test(balance.amount)) {
    return {
      normalizedAmount,
      error: "No pudimos validar tu saldo. Actualizá los datos.",
      isValid: false,
    };
  }

  if (exceedsBalance(normalizedAmount, balance.amount)) {
    return {
      normalizedAmount,
      error: "El monto supera tu saldo disponible.",
      isValid: false,
    };
  }

  return {
    normalizedAmount,
    error: "",
    isValid: true,
  };
}