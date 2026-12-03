import type { DepositCurrency } from "../services/wallet";

export interface DepositAmountValidation {
  normalizedAmount: string;
  error: string | null;
  isValid: boolean;
}

/**
 * Convierte un monto decimal en texto (acepta coma o punto) a unidades mínimas (BigInt)
 * sin perder precisión por coma flotante.
 */
export function toMinorUnits(raw: string, decimals: number): bigint | null {
  const cleaned = raw.trim().replace(",", ".");
  const match = /^(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) return null;

  const [, integerPart, fractionPart = ""] = match;
  if (fractionPart.length > decimals) return null;

  const paddedFraction = fractionPart.padEnd(decimals, "0");
  return BigInt(`${integerPart}${paddedFraction}`);
}

/**
 * Convierte unidades mínimas (BigInt) de vuelta a string decimal con punto.
 */
export function fromMinorUnits(
  units: bigint,
  decimals: number,
  trimTrailingZeros = false,
): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const str = abs.toString().padStart(decimals + 1, "0");
  const integerPart = str.slice(0, str.length - decimals);
  let fractionPart = str.slice(str.length - decimals);

  if (trimTrailingZeros) {
    fractionPart = fractionPart.replace(/0+$/, "");
  }

  const sign = negative ? "-" : "";
  return fractionPart
    ? `${sign}${integerPart}.${fractionPart}`
    : `${sign}${integerPart}`;
}

/**
 * Formatea un número decimal en texto con separador de miles '.' y decimal ',' (es-AR)
 * sin convertir a Number.
 */
export function formatDecimalEsAR(
  raw: string,
  options?: { maxDecimals?: number; minDecimals?: number },
): string {
  const normalized = raw.trim().replace(",", ".");
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) return raw;

  const [, sign, integerPart, rawFraction] = match;
  const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  if (rawFraction === undefined && !options?.minDecimals) {
    return `${sign}${groupedInteger}`;
  }

  let fraction = rawFraction ?? "";
  if (options?.maxDecimals !== undefined) {
    fraction = fraction.slice(0, options.maxDecimals);
  }
  if (options?.minDecimals !== undefined && fraction.length < options.minDecimals) {
    fraction = fraction.padEnd(options.minDecimals, "0");
  }

  return fraction
    ? `${sign}${groupedInteger},${fraction}`
    : `${sign}${groupedInteger}`;
}

/**
 * Formatea un spread decimal (ej. "0.02") a porcentaje es-AR ("2,00 %") sin usar Number.
 */
export function formatSpreadPercent(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return "No disponible";

  const [, sign, integer, fraction = ""] = match;
  const paddedFraction = fraction.padEnd(2, "0");

  const percentInteger = `${integer}${paddedFraction.slice(0, 2)}`.replace(
    /^0+(?=\d)/,
    "",
  );

  const percentFraction = paddedFraction
    .slice(2)
    .replace(/0+$/, "")
    .padEnd(2, "0");

  return `${formatDecimalEsAR(`${sign}${percentInteger}.${percentFraction}`)} %`;
}

/**
 * Valida el monto de un depósito (ARS o USD, hasta 2 decimales) usando aritmética entera BigInt.
 */
export function validateDepositAmount(
  rawValue: string,
  currency: DepositCurrency,
  maxPerDeposit: number,
): DepositAmountValidation {
  const cleaned = rawValue.trim().replace(",", ".");

  if (!cleaned) {
    return {
      normalizedAmount: "",
      error: "Ingresá un monto válido mayor a 0.",
      isValid: false,
    };
  }

  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
    return {
      normalizedAmount: cleaned,
      error:
        "Ingresá un monto válido, sin separadores de miles. Podés usar coma o punto decimal.",
      isValid: false,
    };
  }

  const [, fraction = ""] = cleaned.split(".");
  if (fraction.length > 2) {
    return {
      normalizedAmount: cleaned,
      error: `${currency} admite hasta 2 decimales.`,
      isValid: false,
    };
  }

  const units = toMinorUnits(cleaned, 2);
  if (units === null || units <= 0n) {
    return {
      normalizedAmount: cleaned,
      error: "Ingresá un monto válido mayor a 0.",
      isValid: false,
    };
  }

  if (units < 100n) {
    return {
      normalizedAmount: cleaned,
      error: "El monto mínimo por recarga es 1.",
      isValid: false,
    };
  }

  const maxUnits = toMinorUnits(String(maxPerDeposit), 2);
  if (maxUnits !== null && units > maxUnits) {
    return {
      normalizedAmount: cleaned,
      error: `El monto máximo por recarga es ${maxPerDeposit.toLocaleString("es-AR")} ${currency}.`,
      isValid: false,
    };
  }

  return {
    normalizedAmount: fromMinorUnits(units, 2, true),
    error: null,
    isValid: true,
  };
}
