import { describe, expect, it, vi } from "vitest";

import {
  formatDecimalEsAR,
  formatSpreadPercent,
  fromMinorUnits,
  toMinorUnits,
  validateDepositAmount,
} from "../utils/amounts";
import {
  getPendingDepositKey,
  getPendingExchangeKey,
  getPendingTransferKey,
  readPendingDeposit,
  readPendingExchange,
  readPendingTransfer,
  removePendingItem,
  savePendingDeposit,
  savePendingExchange,
  savePendingTransfer,
} from "../utils/pendingOperations";
import { validateOperationAmount } from "../utils/validateOperationAmount";

describe("Utilidades financieras (amounts.ts)", () => {
  it("convierte montos decimales a unidades mínimas BigInt sin perder precisión", () => {
    expect(toMinorUnits("100.50", 2)).toBe(10050n);
    expect(toMinorUnits("100,5", 2)).toBe(10050n);
    expect(toMinorUnits("0.00000001", 8)).toBe(1n);
    expect(toMinorUnits("999999999999999999.99", 2)).toBe(
      99999999999999999999n,
    );
    expect(toMinorUnits("1.234", 2)).toBeNull();
    expect(toMinorUnits("-5", 2)).toBeNull();
    expect(toMinorUnits("abc", 2)).toBeNull();
  });

  it("convierte unidades mínimas BigInt a string decimal con y sin ceros finales", () => {
    expect(fromMinorUnits(10050n, 2, false)).toBe("100.50");
    expect(fromMinorUnits(10050n, 2, true)).toBe("100.5");
    expect(fromMinorUnits(10000n, 2, true)).toBe("100");
    expect(fromMinorUnits(1n, 8, false)).toBe("0.00000001");
    expect(fromMinorUnits(-250n, 2, false)).toBe("-2.50");
  });

  it("formatea decimales es-AR preservando precisión exacta sin Number", () => {
    expect(formatDecimalEsAR("1000000.50")).toBe("1.000.000,50");
    expect(formatDecimalEsAR("-12345.678", { maxDecimals: 2 })).toBe(
      "-12.345,67",
    );
    expect(formatDecimalEsAR("1000", { minDecimals: 2 })).toBe("1.000,00");
    expect(formatDecimalEsAR("no-es-numero")).toBe("no-es-numero");
  });

  it("formatea spreads decimales como porcentaje es-AR", () => {
    expect(formatSpreadPercent("0.02")).toBe("2,00 %");
    expect(formatSpreadPercent("0.005")).toBe("0,50 %");
    expect(formatSpreadPercent("0.0125")).toBe("1,25 %");
    expect(formatSpreadPercent("invalido")).toBe("No disponible");
  });

  it("valida montos de depósito con aritmética exacta y topes por moneda", () => {
    expect(validateDepositAmount("100000,50", "ARS", 1_000_000)).toEqual({
      normalizedAmount: "100000.5",
      error: null,
      isValid: true,
    });

    expect(validateDepositAmount("1000000.00", "ARS", 1_000_000)).toEqual({
      normalizedAmount: "1000000",
      error: null,
      isValid: true,
    });

    expect(
      validateDepositAmount("1000000.01", "ARS", 1_000_000).error,
    ).toContain("1.000.000 ARS");

    expect(validateDepositAmount("0.99", "USD", 1_000).error).toBe(
      "El monto mínimo por recarga es 1.",
    );

    expect(validateDepositAmount("10.123", "USD", 1_000).error).toBe(
      "USD admite hasta 2 decimales.",
    );

    expect(validateDepositAmount("0", "ARS", 1_000_000).isValid).toBe(false);
    expect(validateDepositAmount("", "ARS", 1_000_000).isValid).toBe(false);
    expect(validateDepositAmount("1,2.3", "ARS", 1_000_000).isValid).toBe(
      false,
    );
  });
});

describe("Validación de montos de operación (validateOperationAmount)", () => {
  it("maneja ceros a la izquierda, números gigantes y precisión de 8 decimales", () => {
    expect(
      validateOperationAmount("00010.50", "ARS", {
        amount: "10.50",
        decimals: 2,
      }),
    ).toEqual({
      normalizedAmount: "00010.50",
      error: "",
      isValid: true,
    });

    expect(
      validateOperationAmount("99999999999999999.01", "ARS", {
        amount: "99999999999999999.00",
        decimals: 2,
      }).error,
    ).toBe("El monto supera tu saldo disponible.");

    expect(
      validateOperationAmount("0.00000001", "BTC", {
        amount: "0.00000001",
        decimals: 8,
      }).isValid,
    ).toBe(true);
  });

  it("rechaza balances ausentes o con formato corrupto", () => {
    expect(validateOperationAmount("10", "ARS", undefined)).toEqual({
      normalizedAmount: "10",
      error: "",
      isValid: false,
    });

    expect(
      validateOperationAmount("10", "ARS", {
        amount: "NaN",
        decimals: 2,
      }),
    ).toEqual({
      normalizedAmount: "10",
      error: "No pudimos validar tu saldo. Actualizá los datos.",
      isValid: false,
    });
  });
});

describe("Persistencia de operaciones pendientes (pendingOperations.ts)", () => {
  it("genera claves por usuario y devuelve null sin sesión", () => {
    expect(getPendingExchangeKey("u1")).toBe("refugio:pending-exchange:u1");
    expect(getPendingTransferKey("u1")).toBe("refugio:pending-transfer:u1");
    expect(getPendingDepositKey("u1")).toBe("refugio:pending-deposit:u1");
    expect(getPendingExchangeKey(null)).toBeNull();
    expect(getPendingTransferKey(null)).toBeNull();
    expect(getPendingDepositKey(null)).toBeNull();
  });

  it("guarda, lee y elimina operaciones válidas y descarta payloads corruptos", () => {
    const exKey = getPendingExchangeKey("u1")!;
    const exchangeOp = {
      from: "ARS" as const,
      to: "USD" as const,
      amount: "1000",
      idempotency_key: "key-12345678",
    };
    expect(savePendingExchange(exKey, exchangeOp)).toBe(true);
    expect(readPendingExchange(exKey)).toEqual(exchangeOp);
    removePendingItem(exKey);
    expect(readPendingExchange(exKey)).toBeNull();

    // Misma moneda o clave corta -> null
    sessionStorage.setItem(
      exKey,
      JSON.stringify({ ...exchangeOp, to: "ARS" }),
    );
    expect(readPendingExchange(exKey)).toBeNull();
    sessionStorage.setItem(exKey, "{json-roto");
    expect(readPendingExchange(exKey)).toBeNull();

    // Transferencia válida e inválida
    const trKey = getPendingTransferKey("u1")!;
    const transferOp = {
      to_alias: "ana.refugio",
      recipient_name: "Ana",
      currency: "USDT" as const,
      amount: "25.5",
      idempotency_key: "tr-key-12345678",
    };
    expect(savePendingTransfer(trKey, transferOp)).toBe(true);
    expect(readPendingTransfer(trKey)).toEqual(transferOp);
    sessionStorage.setItem(
      trKey,
      JSON.stringify({ ...transferOp, to_alias: "a" }),
    );
    expect(readPendingTransfer(trKey)).toBeNull();

    // Depósito válido e inválido (BTC no permitido en depósito)
    const depKey = getPendingDepositKey("u1")!;
    const depositOp = {
      currency: "USD" as const,
      amount: "500",
      idempotency_key: "dep-key-12345678",
    };
    expect(savePendingDeposit(depKey, depositOp)).toBe(true);
    expect(readPendingDeposit(depKey)).toEqual(depositOp);
    sessionStorage.setItem(
      depKey,
      JSON.stringify({ ...depositOp, currency: "BTC" }),
    );
    expect(readPendingDeposit(depKey)).toBeNull();
  });

  it("devuelve false si sessionStorage.setItem lanza excepción", () => {
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });

    expect(
      savePendingTransfer("refugio:pending-transfer:u1", {
        to_alias: "ana.refugio",
        recipient_name: "Ana",
        currency: "ARS",
        amount: "100",
        idempotency_key: "key-12345678",
      }),
    ).toBe(false);

    expect(
      savePendingDeposit("refugio:pending-deposit:u1", {
        currency: "ARS",
        amount: "100",
        idempotency_key: "key-12345678",
      }),
    ).toBe(false);

    spy.mockRestore();
  });
});
