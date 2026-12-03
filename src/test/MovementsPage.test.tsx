import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MovementsPage from "../pages/MovementsPage";
import { ApiError } from "../services/api";
import { getTransactions } from "../services/history";
import { makeTransaction } from "./fixtures";

vi.mock("../services/history", () => ({
  getTransactions: vi.fn(),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <MovementsPage />
    </MemoryRouter>,
  );
}

describe("Historial de Movimientos (MovementsPage)", () => {
  beforeEach(() => {
    vi.mocked(getTransactions).mockReset();
  });

  it("muestra estado vacío real sin inventar movimientos de ejemplo cuando la cuenta no tiene historial", async () => {
    vi.mocked(getTransactions).mockResolvedValue({
      transactions: [],
      next_cursor: null,
    });

    renderPage();

    expect(
      await screen.findByText("Todavía no tenés movimientos registrados"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Movimientos de ejemplo/i),
    ).not.toBeInTheDocument();
  });

  it("muestra error real con reintento ante fallo de API sin inyectar datos demo", async () => {
    vi.mocked(getTransactions)
      .mockRejectedValueOnce(new ApiError("Servicio caído", 503))
      .mockResolvedValueOnce({
        transactions: [makeTransaction({ id: "tx-real-1" })],
        next_cursor: null,
      });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no está disponible temporalmente/,
    );
    expect(
      screen.queryByText(/Movimientos de ejemplo/i),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Recarga de saldo")).toBeInTheDocument();
  });

  it("renderiza todos los tipos de transacción y envía filtros combinados al backend", async () => {
    const sampleTxs = [
      makeTransaction({ id: "tx-1", type: "DEPOSIT", email_status: "SENT" }),
      makeTransaction({
        id: "tx-2",
        type: "BUY",
        from: { currency: "ARS", amount: "12000", balance_after: "88000" },
        to: { currency: "USDT", amount: "10.00", balance_after: "10.00" },
        rate: "1200.00",
        email_status: "PENDING",
      }),
      makeTransaction({
        id: "tx-3",
        type: "TRANSFER",
        direction: "sent",
        from: { currency: "USD", amount: "20.00", balance_after: "80.00" },
        to: null,
        counterparty: { name: "Martín Gómez", alias: "martin.refugio" },
        email_status: "FAILED",
      }),
      makeTransaction({
        id: "tx-4",
        type: "SELL",
        from: { currency: "BTC", amount: "0.001", balance_after: "0.009" },
        to: { currency: "USD", amount: "95.00", balance_after: "175.00" },
        rate: "95000.00",
        email_status: null,
      }),
    ];

    vi.mocked(getTransactions).mockResolvedValue({
      transactions: sampleTxs,
      next_cursor: null,
    });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Recarga de saldo")).toBeInTheDocument();
    expect(screen.getByText("Compra de USDT")).toBeInTheDocument();
    expect(screen.getByText("Transferencia a Martín Gómez")).toBeInTheDocument();
    expect(screen.getByText("Venta de BTC")).toBeInTheDocument();
    expect(screen.getByText("Email enviado")).toBeInTheDocument();
    expect(screen.getByText("Email pendiente")).toBeInTheDocument();
    expect(screen.getByText("Email falló")).toBeInTheDocument();

    // Filtro por categoría "Conversiones" y moneda "BTC"
    await user.click(screen.getByRole("button", { name: "Conversiones" }));
    await waitFor(() => {
      expect(getTransactions).toHaveBeenLastCalledWith(
        { limit: 20, cursor: undefined, types: ["BUY", "SELL", "EXCHANGE"] },
        expect.any(AbortSignal),
      );
    });

    vi.mocked(getTransactions).mockResolvedValueOnce({
      transactions: [],
      next_cursor: null,
    });

    await user.selectOptions(screen.getByLabelText("Moneda:"), "BTC");
    await waitFor(() => {
      expect(getTransactions).toHaveBeenLastCalledWith(
        {
          limit: 20,
          cursor: undefined,
          types: ["BUY", "SELL", "EXCHANGE"],
          currency: "BTC",
        },
        expect.any(AbortSignal),
      );
    });

    expect(
      await screen.findByText("No hay movimientos con estos filtros"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await waitFor(() => {
      expect(getTransactions).toHaveBeenLastCalledWith(
        { limit: 20, cursor: undefined },
        expect.any(AbortSignal),
      );
    });
  });

  it("pagina resultados por cursor y conserva la lista si falla la carga de la siguiente página", async () => {
    vi.mocked(getTransactions)
      .mockResolvedValueOnce({
        transactions: [makeTransaction({ id: "tx-page-1" })],
        next_cursor: "cursor-2",
      })
      .mockRejectedValueOnce(new Error("Timeout"))
      .mockResolvedValueOnce({
        transactions: [
          makeTransaction({
            id: "tx-page-2",
            type: "EXCHANGE",
            from: { currency: "ARS", amount: "1000", balance_after: "99000" },
            to: { currency: "USD", amount: "1.00", balance_after: "101.00" },
            rate: "1000.00",
          }),
        ],
        next_cursor: null,
      });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Recarga de saldo")).toBeInTheDocument();

    const loadMoreBtn = screen.getByRole("button", {
      name: "Cargar más movimientos",
    });

    // Falla la primera vez -> muestra alerta y mantiene tx-page-1
    await user.click(loadMoreBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /No pudimos cargar más transacciones/,
    );
    expect(screen.getByText("Recarga de saldo")).toBeInTheDocument();

    // Segundo intento exitoso -> concatena tx-page-2 y oculta botón
    await user.click(loadMoreBtn);
    expect(
      await screen.findByText("Conversión ARS → USD"),
    ).toBeInTheDocument();
    expect(screen.getByText("Recarga de saldo")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cargar más movimientos" }),
    ).not.toBeInTheDocument();
  });

  it("abre y cierra el modal de detalle por teclado y clic mostrando la información completa", async () => {
    vi.mocked(getTransactions).mockResolvedValue({
      transactions: [
        makeTransaction({
          id: "tx-detail-999",
          type: "BUY",
          from: { currency: "ARS", amount: "12000", balance_after: "88000" },
          to: { currency: "BTC", amount: "0.0001", balance_after: "0.0001" },
          rate: "120000000",
          email_status: "SENT",
        }),
      ],
      next_cursor: null,
    });

    const user = userEvent.setup();
    renderPage();

    const row = (await screen.findByText("Compra de BTC")).closest(
      '[role="button"]',
    ) as HTMLElement;
    row.focus();
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("tx-detail-999")).toBeInTheDocument();
    expect(within(dialog).getByText("CoinGecko")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
