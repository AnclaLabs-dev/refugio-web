import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch } from "../services/api";
import { getAuthErrorMessage } from "../services/authErrors";
import {
  MAX_CHAT_MESSAGE_LENGTH,
  MAX_HISTORY_ITEMS,
  sendChatMessage,
} from "../services/chat";
import { createExchange, getExchangeQuote } from "../services/exchange";
import { createGoal, getGoals, updateGoal } from "../services/goals";
import { getTransactions } from "../services/history";
import { getRateHistory, getRates } from "../services/rates";
import { getWalletSummary } from "../services/summary";
import {
  createTransfer,
  lookupAlias,
  normalizeAlias,
  validateAliasFormat,
} from "../services/transfer";
import { getMe, updateUserAlias, updateUserName } from "../services/user";
import { createDeposit, getWallet } from "../services/wallet";
import { makeBackendUser, walletResponse } from "./fixtures";

describe("Servicios de dominio", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  describe("wallet.ts", () => {
    it("getWallet sincroniza con /auth/sync y reintenta si recibe 404", async () => {
      const controller = new AbortController();
      vi.mocked(apiFetch)
        .mockRejectedValueOnce(new ApiError("No encontrado", 404))
        .mockResolvedValueOnce({ user: { id: "u1" } })
        .mockResolvedValueOnce(walletResponse());

      const res = await getWallet(controller.signal);

      expect(res.wallet.id).toBe("wallet-test");
      expect(apiFetch).toHaveBeenNthCalledWith(1, "/wallet", {
        signal: controller.signal,
      });
      expect(apiFetch).toHaveBeenNthCalledWith(2, "/auth/sync", {
        method: "POST",
        signal: controller.signal,
      });
      expect(apiFetch).toHaveBeenNthCalledWith(3, "/wallet", {
        signal: controller.signal,
      });
    });

    it("getWallet propaga errores distintos de 404 sin invocar /auth/sync", async () => {
      const controller = new AbortController();
      vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError("Error", 500));

      await expect(getWallet(controller.signal)).rejects.toThrow("Error");
      expect(apiFetch).toHaveBeenCalledTimes(1);
    });

    it("createDeposit envía el contrato estricto con monto normalizado e idempotency_key", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce({ replayed: false });

      await createDeposit({
        currency: "ARS",
        amount: 50000,
        idempotency_key: "dep-key-12345678",
      });

      expect(apiFetch).toHaveBeenCalledWith("/wallet/deposit", {
        method: "POST",
        body: JSON.stringify({
          currency: "ARS",
          amount: "50000",
          idempotency_key: "dep-key-12345678",
        }),
        signal: undefined,
      });
    });
  });

  describe("user.ts", () => {
    it("getMe ejecuta /auth/sync y reintenta ante 404", async () => {
      const backendUser = makeBackendUser();
      vi.mocked(apiFetch)
        .mockRejectedValueOnce(new ApiError("No sincronizado", 404))
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ user: backendUser });

      const user = await getMe();

      expect(user).toEqual(backendUser);
      expect(apiFetch).toHaveBeenCalledTimes(3);
    });

    it("updateUserName y updateUserAlias envían PATCH /me", async () => {
      const updated = makeBackendUser({ name: "Laura", alias: "laura.refugio" });
      vi.mocked(apiFetch).mockResolvedValue({ user: updated });

      await updateUserName("Laura");
      expect(apiFetch).toHaveBeenLastCalledWith("/me", {
        method: "PATCH",
        body: JSON.stringify({ name: "Laura" }),
        signal: undefined,
      });

      await updateUserAlias("laura.refugio");
      expect(apiFetch).toHaveBeenLastCalledWith("/me", {
        method: "PATCH",
        body: JSON.stringify({ alias: "laura.refugio" }),
        signal: undefined,
      });
    });
  });

  describe("transfer.ts", () => {
    it("normaliza y valida formatos de alias", () => {
      expect(normalizeAlias("  Ana.Refugio  ")).toBe("ana.refugio");
      expect(validateAliasFormat("")).toContain("Ingresá el alias");
      expect(validateAliasFormat("ab")).toContain("al menos 3 caracteres");
      expect(validateAliasFormat("a".repeat(31))).toContain("30 caracteres");
      expect(validateAliasFormat(".ana")).toContain("solo admite letras");
      expect(validateAliasFormat("ana..refugio")).toContain("solo admite letras");
      expect(validateAliasFormat("ana refugio")).toContain("solo admite letras");
      expect(validateAliasFormat("Ana.Refugio.2026")).toBeNull();
    });

    it("lookupAlias codifica el alias normalizado y createTransfer normaliza to_alias", async () => {
      vi.mocked(apiFetch)
        .mockResolvedValueOnce({
          profile: { name: "Ana", alias: "ana.refugio" },
        })
        .mockResolvedValueOnce({ replayed: false });

      const profile = await lookupAlias("  ANA.Refugio ");
      expect(profile.alias).toBe("ana.refugio");
      expect(apiFetch).toHaveBeenNthCalledWith(1, "/aliases/ana.refugio", {
        signal: undefined,
      });

      await createTransfer({
        to_alias: " ANA.Refugio ",
        currency: "USD",
        amount: "25",
        idempotency_key: "tr-key-12345678",
      });
      expect(apiFetch).toHaveBeenNthCalledWith(2, "/transfers", {
        method: "POST",
        body: JSON.stringify({
          to_alias: "ana.refugio",
          currency: "USD",
          amount: "25",
          idempotency_key: "tr-key-12345678",
        }),
        signal: undefined,
      });
    });
  });

  describe("chat.ts", () => {
    it("rechaza mensajes vacíos y recorta mensaje e historial a los límites del backend", async () => {
      await expect(sendChatMessage("   ")).rejects.toThrow(
        "El mensaje no puede estar vacío",
      );

      vi.mocked(apiFetch).mockResolvedValueOnce({
        reply: { message: "Respuesta", type: "answer" },
      });

      const longHistory = Array.from({ length: 15 }, (_, index) => ({
        role: (index % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
        content: `m-${index}-${"x".repeat(2500)}`,
      }));

      await sendChatMessage("a".repeat(700), longHistory);

      const [, options] = vi.mocked(apiFetch).mock.calls[0] as [
        string,
        { body: string },
      ];
      const payload = JSON.parse(options.body);
      expect(payload.message).toHaveLength(MAX_CHAT_MESSAGE_LENGTH);
      expect(payload.history).toHaveLength(MAX_HISTORY_ITEMS);
      expect(payload.history[0].content.startsWith("m-5-")).toBe(true);
      expect(payload.history[0].content).toHaveLength(2000);
    });
  });

  describe("history.ts, rates.ts, exchange.ts, goals.ts y summary.ts", () => {
    it("serializa los filtros de getTransactions en la querystring", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce({
        transactions: [],
        next_cursor: null,
      });

      await getTransactions({
        types: ["BUY", "SELL"],
        currency: "USDT",
        direction: "sent",
        flow: "out",
        from: "2026-01-01",
        to: "2026-12-01",
        limit: 20,
        cursor: "cur-1",
      });

      expect(apiFetch).toHaveBeenCalledWith(
        "/wallet/transactions?type=BUY%2CSELL&currency=USDT&direction=sent&flow=out&from=2026-01-01&to=2026-12-01&limit=20&cursor=cur-1",
        { signal: undefined },
      );
    });

    it("getRates y getRateHistory llaman a endpoints públicos sin autenticación", async () => {
      vi.mocked(apiFetch).mockResolvedValue({ rates: [], history: [] });

      await getRates();
      expect(apiFetch).toHaveBeenLastCalledWith("/rates", {
        requiresAuth: false,
        signal: undefined,
      });

      await getRateHistory({
        base: "btc",
        quote: "usd",
        from: "2026-10-01",
        to: "2026-11-01",
      });
      expect(apiFetch).toHaveBeenLastCalledWith(
        "/rates/history?base=BTC&quote=USD&to=2026-11-01&from=2026-10-01",
        { requiresAuth: false, signal: undefined },
      );

      await getRateHistory({ base: "usd", quote: "ars", days: 30 });
      const lastUrl = vi.mocked(apiFetch).mock.calls.at(-1)?.[0] as string;
      expect(lastUrl).toMatch(
        /^\/rates\/history\?base=USD&quote=ARS&to=\d{4}-\d{2}-\d{2}&from=\d{4}-\d{2}-\d{2}$/,
      );
    });

    it("exchange, goals y summary invocan los endpoints y métodos correctos", async () => {
      vi.mocked(apiFetch).mockResolvedValue({});

      await getExchangeQuote({ from: "ARS", to: "USD", amount: "1000" });
      expect(apiFetch).toHaveBeenLastCalledWith("/exchange/quote", {
        method: "POST",
        body: JSON.stringify({ from: "ARS", to: "USD", amount: "1000" }),
        signal: undefined,
      });

      await createExchange({
        from: "ARS",
        to: "USD",
        amount: "1000",
        idempotency_key: "ex-key-12345678",
      });
      expect(apiFetch).toHaveBeenLastCalledWith("/exchange", {
        method: "POST",
        body: JSON.stringify({
          from: "ARS",
          to: "USD",
          amount: "1000",
          idempotency_key: "ex-key-12345678",
        }),
      });

      await getGoals();
      expect(apiFetch).toHaveBeenLastCalledWith("/goals", {
        signal: undefined,
        cache: "no-store",
      });

      await createGoal({ name: "Viaje", target_usd: "1000.00" });
      expect(apiFetch).toHaveBeenLastCalledWith("/goals", {
        method: "POST",
        body: JSON.stringify({ name: "Viaje", target_usd: "1000.00" }),
      });

      await updateGoal("goal/1", { name: "Viaje 2", target_usd: "2000.00" });
      expect(apiFetch).toHaveBeenLastCalledWith("/goals/goal%2F1", {
        method: "PATCH",
        body: JSON.stringify({ name: "Viaje 2", target_usd: "2000.00" }),
      });

      await getWalletSummary();
      expect(apiFetch).toHaveBeenLastCalledWith("/wallet/summary?days=7", {
        signal: undefined,
      });
    });
  });

  describe("authErrors.ts", () => {
    it("traduce todos los códigos conocidos de Firebase y usa fallback para desconocidos", () => {
      expect(getAuthErrorMessage("auth/invalid-credential")).toBe(
        "Correo o contraseña incorrectos.",
      );
      expect(getAuthErrorMessage("auth/user-not-found")).toBe(
        "Correo o contraseña incorrectos.",
      );
      expect(getAuthErrorMessage("auth/wrong-password")).toBe(
        "Correo o contraseña incorrectos.",
      );
      expect(getAuthErrorMessage("auth/email-already-in-use")).toContain(
        "Ya existe una cuenta",
      );
      expect(getAuthErrorMessage("auth/weak-password")).toContain("6 caracteres");
      expect(getAuthErrorMessage("auth/invalid-email")).toContain("no es válido");
      expect(getAuthErrorMessage("auth/network-request-failed")).toContain(
        "conexión",
      );
      expect(getAuthErrorMessage("auth/too-many-requests")).toContain(
        "Demasiados intentos",
      );
      expect(getAuthErrorMessage("auth/operation-not-allowed")).toContain(
        "Google no está habilitado",
      );
      expect(getAuthErrorMessage("auth/popup-closed-by-user")).toContain(
        "cancelado",
      );
      expect(getAuthErrorMessage("auth/popup-blocked")).toContain(
        "ventana emergente",
      );
      expect(getAuthErrorMessage("auth/cancelled-popup-request")).toContain(
        "cancelada",
      );
      expect(
        getAuthErrorMessage("auth/account-exists-with-different-credential"),
      ).toContain("vincularla con Google");
      expect(getAuthErrorMessage("auth/desconocido")).toBe(
        "Ocurrió un error inesperado. Por favor, intentá de nuevo.",
      );
    });
  });
});
