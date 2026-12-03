import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DashboardPage from "../pages/DashboardPage";
import { ApiError } from "../services/api";
import { createDeposit, getWallet } from "../services/wallet";
import {
  makeDepositResult,
  PENDING_DEPOSIT_KEY,
  walletResponse,
} from "./fixtures";

vi.mock("../components/dashboard/QuotesPanel", () => ({
  QuotesPanel: () => <section data-testid="quotes-panel">QuotesPanel</section>,
}));

vi.mock("../components/dashboard/RateHistoryComparator", () => ({
  RateHistoryComparator: () => (
    <section data-testid="rate-comparator">RateHistoryComparator</section>
  ),
}));

vi.mock("../services/wallet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/wallet")>();
  return {
    ...actual,
    getWallet: vi.fn(),
    createDeposit: vi.fn(),
  };
});

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/transfer" element={<div>Pantalla Transfer</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DashboardPage y recargas de saldo", () => {
  beforeEach(() => {
    vi.mocked(getWallet).mockReset().mockResolvedValue(walletResponse());
    vi.mocked(createDeposit)
      .mockReset()
      .mockImplementation(async (params) =>
        makeDepositResult({
          currency: params.currency,
          amount: String(params.amount),
          idempotency_key: params.idempotency_key ?? "dep-key-12345678",
        }),
      );
  });

  it("muestra balances formateados y permite reintentar ante error de carga", async () => {
    vi.mocked(getWallet)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(walletResponse());

    const user = userEvent.setup();
    renderDashboard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tus balances.",
    );

    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("100.000,00")).toBeInTheDocument();
    expect(screen.getByText("0,01000000")).toBeInTheDocument();
  });

  it("navega a /transfer desde el botón Transferir", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await screen.findByText("100.000,00");
    await user.click(screen.getByRole("button", { name: "Transferir" }));
    expect(await screen.findByText("Pantalla Transfer")).toBeInTheDocument();
  });

  it("valida montos de recarga (mínimo, máximo, decimales y coma decimal) y acredita en PostgreSQL", async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText("100.000,00");

    await user.click(screen.getByRole("button", { name: "+ Recargar saldo" }));
    const dialog = screen.getByRole("dialog", { name: "Recargar saldo" });
    const amountInput = within(dialog).getByLabelText(/^Monto a recargar/);

    // Monto menor a 1
    await user.clear(amountInput);
    await user.type(amountInput, "0,50");
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recarga" }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "El monto mínimo por recarga es 1.",
    );
    expect(createDeposit).not.toHaveBeenCalled();

    // Cambia a USD y supera tope de 1.000 USD
    await user.selectOptions(
      within(dialog).getByLabelText("Moneda a recargar"),
      "USD",
    );
    expect(amountInput).toHaveValue("500");

    await user.clear(amountInput);
    await user.type(amountInput, "1000,01");
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recarga" }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "El monto máximo por recarga es 1.000 USD.",
    );
    expect(createDeposit).not.toHaveBeenCalled();

    // Monto válido con coma decimal -> normalizado sin parseFloat
    await user.clear(amountInput);
    await user.type(amountInput, "250,50");
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recarga" }),
    );

    expect(
      await within(dialog).findByText(
        "¡Recarga exitosa! Se acreditaron $250,5 USD en tu cuenta.",
      ),
    ).toBeInTheDocument();

    expect(createDeposit).toHaveBeenCalledWith({
      currency: "USD",
      amount: "250.5",
      idempotency_key: expect.any(String),
    });

    await waitFor(() => {
      expect(getWallet).toHaveBeenCalledTimes(2);
    });
    expect(sessionStorage.getItem(PENDING_DEPOSIT_KEY)).toBeNull();
  });

  it("persiste recargas pendientes ante fallo de red y reintenta con la misma idempotency_key", async () => {
    vi.mocked(createDeposit)
      .mockRejectedValueOnce(new TypeError("Network failed"))
      .mockImplementationOnce(async (params) =>
        makeDepositResult(
          {
            currency: params.currency,
            amount: String(params.amount),
            idempotency_key: params.idempotency_key ?? "dep-key-12345678",
          },
          true,
        ),
      );

    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText("100.000,00");

    await user.click(screen.getByRole("button", { name: "+ Recargar saldo" }));
    const dialog = screen.getByRole("dialog", { name: "Recargar saldo" });

    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recarga" }),
    );

    expect(
      await within(dialog).findByText("Recarga pendiente de respuesta"),
    ).toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_DEPOSIT_KEY)).not.toBeNull();

    const firstCall = vi.mocked(createDeposit).mock.calls[0][0];

    // Cerrar modal muestra banner de recuperación en el Dashboard
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(
      screen.getByRole("heading", { name: "Recarga pendiente de respuesta" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Recuperar recarga" }));
    const reopenedDialog = screen.getByRole("dialog", {
      name: "Recargar saldo",
    });

    await user.click(
      within(reopenedDialog).getByRole("button", {
        name: "Recuperar resultado o reintentar",
      }),
    );

    expect(
      await within(reopenedDialog).findByText(
        /¡Recarga recuperada sin duplicación!/,
      ),
    ).toBeInTheDocument();
    expect(createDeposit).toHaveBeenCalledTimes(2);
    expect(vi.mocked(createDeposit).mock.calls[1][0]).toEqual(firstCall);
    expect(sessionStorage.getItem(PENDING_DEPOSIT_KEY)).toBeNull();
  });

  it("descarta la recarga pendiente ante rechazo definitivo 422 del backend", async () => {
    vi.mocked(createDeposit).mockRejectedValueOnce(
      new ApiError("Superaste el tope diario.", 422),
    );

    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText("100.000,00");

    await user.click(screen.getByRole("button", { name: "+ Recargar saldo" }));
    const dialog = screen.getByRole("dialog", { name: "Recargar saldo" });
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar recarga" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Superaste el tope diario.",
    );
    expect(sessionStorage.getItem(PENDING_DEPOSIT_KEY)).toBeNull();
  });
});
