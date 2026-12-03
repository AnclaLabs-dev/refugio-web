import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import TransferPage from "../pages/TransferPage";
import { ApiError } from "../services/api";
import { createTransfer, lookupAlias } from "../services/transfer";
import { getMe } from "../services/user";
import { getWallet } from "../services/wallet";
import {
  makeBackendUser,
  makePublicProfile,
  makeTransferResult,
  PENDING_TRANSFER_KEY,
  walletResponse,
} from "./fixtures";

vi.mock("../services/transfer", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../services/transfer")>();
  return {
    ...actual,
    lookupAlias: vi.fn(),
    createTransfer: vi.fn(),
  };
});

vi.mock("../services/wallet", () => ({
  getWallet: vi.fn(),
}));

vi.mock("../services/user", () => ({
  getMe: vi.fn(),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <TransferPage />
    </MemoryRouter>,
  );
}

async function advanceToAmountStep(
  user: ReturnType<typeof userEvent.setup>,
  alias = "ana.refugio",
) {
  const input = await screen.findByLabelText(/^Alias de Refugio/);
  await user.type(input, alias);
  await user.click(
    screen.getByRole("button", { name: "Validar alias y continuar" }),
  );
  await screen.findByText("Elegí la moneda");
}

describe("Transferencias por alias (TransferPage)", () => {
  beforeEach(() => {
    vi.mocked(getWallet).mockReset().mockResolvedValue(walletResponse());
    vi.mocked(getMe).mockReset().mockResolvedValue(makeBackendUser());
    vi.mocked(lookupAlias).mockReset().mockResolvedValue(makePublicProfile());
    vi.mocked(createTransfer)
      .mockReset()
      .mockImplementation(async (params) =>
        makeTransferResult({
          currency: params.currency,
          amount: params.amount,
          idempotency_key: params.idempotency_key,
        }),
      );
  });

  it("muestra error y permite reintentar si falla la carga inicial de billetera", async () => {
    vi.mocked(getWallet)
      .mockRejectedValueOnce(new Error("Sin conexión"))
      .mockResolvedValueOnce(walletResponse());

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tus saldos.",
    );

    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByLabelText(/^Alias de Refugio/),
    ).toBeInTheDocument();
  });

  it("valida formato de alias, bloquea auto-transferencia y maneja 404 sin avanzar", async () => {
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByLabelText(/^Alias de Refugio/);
    const submit = screen.getByRole("button", {
      name: "Validar alias y continuar",
    });

    // Alias demasiado corto
    await user.type(input, "ab");
    await user.click(submit);
    expect(screen.getByText(/al menos 3 caracteres/)).toBeInTheDocument();
    expect(lookupAlias).not.toHaveBeenCalled();

    // Auto-transferencia contra myAlias (usuario.refugio)
    await user.clear(input);
    await user.type(input, "USUARIO.REFUGIO");
    await user.click(submit);
    expect(
      screen.getByText("No podés transferir a tu propia cuenta de Refugio."),
    ).toBeInTheDocument();
    expect(lookupAlias).not.toHaveBeenCalled();

    // 404 del servidor
    vi.mocked(lookupAlias).mockRejectedValueOnce(
      new ApiError("No encontrado", 404),
    );
    await user.clear(input);
    await user.type(input, "no.existe");
    await user.click(submit);
    expect(
      await screen.findByText(/No existe ninguna cuenta de Refugio con ese alias/),
    ).toBeInTheDocument();
  });

  it("valida montos, decimales, atajos porcentuales, saldo insuficiente y tope diario", async () => {
    vi.mocked(getWallet).mockResolvedValue({
      wallet: {
        id: "w-rich",
        balances: [
          {
            currency_code: "ARS",
            name: "Peso argentino",
            type: "fiat",
            decimals: 2,
            amount: "100000.00",
            updated_at: "2026-12-01T00:00:00.000Z",
          },
          {
            currency_code: "USD",
            name: "Dólar estadounidense",
            type: "fiat",
            decimals: 2,
            amount: "200000.00",
            updated_at: "2026-12-01T00:00:00.000Z",
          },
          {
            currency_code: "USDT",
            name: "Tether",
            type: "crypto",
            decimals: 6,
            amount: "50.000000",
            updated_at: "2026-12-01T00:00:00.000Z",
          },
          {
            currency_code: "BTC",
            name: "Bitcoin",
            type: "crypto",
            decimals: 8,
            amount: "0.00000001",
            updated_at: "2026-12-01T00:00:00.000Z",
          },
        ],
      },
    });

    const user = userEvent.setup();
    renderPage();
    await advanceToAmountStep(user);

    // Atajo 50% en ARS -> 50000
    await user.click(screen.getByRole("button", { name: "50%" }));
    expect(screen.getByLabelText(/^Monto en ARS/)).toHaveValue("50000");

    // Excede saldo en ARS
    const arsInput = screen.getByLabelText(/^Monto en ARS/);
    await user.clear(arsInput);
    await user.type(arsInput, "100000.01");
    await user.click(
      screen.getByRole("button", { name: "Revisar transferencia" }),
    );
    expect(screen.getByText(/Saldo insuficiente/)).toBeInTheDocument();

    // Cambia a USD y supera tope diario (100.000 USD)
    await user.click(
      screen.getByRole("button", { name: /Dólar estadounidense/i }),
    );
    expect(screen.getByLabelText(/^Monto en USD/)).toHaveValue("");
    await user.type(screen.getByLabelText(/^Monto en USD/), "100001");
    await user.click(
      screen.getByRole("button", { name: "Revisar transferencia" }),
    );
    expect(screen.getByText(/El tope máximo por transferencia/)).toBeInTheDocument();

    // Cambia a BTC (saldo 1 satoshi): 25% -> 0 -> avisa que es demasiado bajo
    await user.click(screen.getByRole("button", { name: /BTC/i }));
    await user.click(screen.getByRole("button", { name: "25%" }));
    expect(
      screen.getByText(
        "El saldo disponible es demasiado bajo para este porcentaje.",
      ),
    ).toBeInTheDocument();
  });

  it("completa el flujo completo hasta el comprobante y permite iniciar otra transferencia", async () => {
    const user = userEvent.setup();
    renderPage();
    await advanceToAmountStep(user);

    await user.type(screen.getByLabelText(/^Monto en ARS/), "10000,50");
    await user.click(
      screen.getByRole("button", { name: "Revisar transferencia" }),
    );

    expect(
      screen.getByRole("heading", {
        name: "Revisá y confirmá tu transferencia",
      }),
    ).toBeInTheDocument();
    // Saldo restante estimado exacto: 100000.00 - 10000.50 = 89.999,50 ARS
    expect(screen.getByText("89.999,50 ARS")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Confirmar y transferir" }),
    );

    expect(
      await screen.findByRole("heading", { name: "¡Transferencia enviada!" }),
    ).toBeInTheDocument();

    expect(createTransfer).toHaveBeenCalledWith({
      to_alias: "ana.refugio",
      currency: "ARS",
      amount: "10000.5",
      idempotency_key: expect.any(String),
    });
    expect(sessionStorage.getItem(PENDING_TRANSFER_KEY)).toBeNull();

    await waitFor(() => {
      expect(getWallet).toHaveBeenCalledTimes(2);
    });

    await user.click(
      screen.getByRole("button", { name: "Hacer otra transferencia" }),
    );
    expect(
      await screen.findByLabelText(/^Alias de Refugio/),
    ).toHaveValue("");
  });

  it("persiste la transferencia ante error de red y reintenta con la misma idempotency_key", async () => {
    vi.mocked(createTransfer)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementationOnce(async (params) =>
        makeTransferResult(
          {
            currency: params.currency,
            amount: params.amount,
            idempotency_key: params.idempotency_key,
          },
          true,
        ),
      );

    const user = userEvent.setup();
    renderPage();
    await advanceToAmountStep(user);

    await user.type(screen.getByLabelText(/^Monto en ARS/), "2500");
    await user.click(
      screen.getByRole("button", { name: "Revisar transferencia" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar y transferir" }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Transferencia pendiente de respuesta",
      }),
    ).toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_TRANSFER_KEY)).not.toBeNull();

    const firstCall = vi.mocked(createTransfer).mock.calls[0][0];

    await user.click(
      screen.getByRole("button", {
        name: "Recuperar resultado o reintentar",
      }),
    );

    expect(
      await screen.findByRole("heading", { name: "¡Transferencia enviada!" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Operación recuperada (sin cobro duplicado)"),
    ).toBeInTheDocument();

    expect(createTransfer).toHaveBeenCalledTimes(2);
    expect(vi.mocked(createTransfer).mock.calls[1][0]).toEqual(firstCall);
    expect(sessionStorage.getItem(PENDING_TRANSFER_KEY)).toBeNull();
  });

  it("descarta la transferencia pendiente si el servidor responde rechazo definitivo (409/422)", async () => {
    vi.mocked(createTransfer).mockRejectedValueOnce(
      new ApiError("Saldo insuficiente en servidor.", 422),
    );

    const user = userEvent.setup();
    renderPage();
    await advanceToAmountStep(user);

    await user.type(screen.getByLabelText(/^Monto en ARS/), "1000");
    await user.click(
      screen.getByRole("button", { name: "Revisar transferencia" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar y transferir" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Saldo insuficiente en servidor.",
    );
    expect(sessionStorage.getItem(PENDING_TRANSFER_KEY)).toBeNull();
    expect(
      screen.queryByRole("heading", {
        name: "Transferencia pendiente de respuesta",
      }),
    ).not.toBeInTheDocument();
  });

  it("recupera automáticamente una transferencia pendiente guardada en sessionStorage al montar", async () => {
    sessionStorage.setItem(
      PENDING_TRANSFER_KEY,
      JSON.stringify({
        to_alias: "ana.refugio",
        recipient_name: "Ana García",
        currency: "USD",
        amount: "15",
        idempotency_key: "saved-tr-key-1234",
      }),
    );

    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "Transferencia pendiente de respuesta",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Recuperar resultado o reintentar",
      }),
    );

    expect(createTransfer).toHaveBeenCalledWith({
      to_alias: "ana.refugio",
      currency: "USD",
      amount: "15",
      idempotency_key: "saved-tr-key-1234",
    });
    expect(
      await screen.findByRole("heading", { name: "¡Transferencia enviada!" }),
    ).toBeInTheDocument();
  });
});
