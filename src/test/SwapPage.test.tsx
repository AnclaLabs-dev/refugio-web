import {
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import SwapPage from "../pages/SwapPage";
import {
  createExchange,
  getExchangeQuote,
} from "../services/exchange";
import { getWallet } from "../services/wallet";
import {
  makeExchangeResult,
  makeQuote,
  walletResponse,
} from "./fixtures";

vi.mock("../services/exchange", () => ({
  createExchange: vi.fn(),
  getExchangeQuote: vi.fn(),
}));

vi.mock("../services/wallet", () => ({
  getWallet: vi.fn(),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <SwapPage />
    </MemoryRouter>,
  );
}

describe("Intercambiar", () => {
  beforeEach(() => {
    vi.mocked(getWallet)
      .mockReset()
      .mockResolvedValue(walletResponse());

    vi.mocked(getExchangeQuote)
      .mockReset()
      .mockImplementation(async (params) => ({
        quote: makeQuote({
          from_currency: params.from,
          to_currency: params.to,
          from_amount: params.amount,
          type: "EXCHANGE",
        }),
      }));

    vi.mocked(createExchange)
      .mockReset()
      .mockImplementation(async (operation) =>
        makeExchangeResult(operation),
      );
  });

  it.each([
    {
      index: "0",
      from: "ARS",
      to: "USD",
      amount: "1000",
    },
    {
      index: "1",
      from: "USD",
      to: "ARS",
      amount: "10",
    },
    {
      index: "2",
      from: "USDT",
      to: "BTC",
      amount: "10",
    },
    {
      index: "3",
      from: "BTC",
      to: "USDT",
      amount: "0.001",
    },
  ])(
    "consulta la cotización de $from a $to",
    async ({ index, from, to, amount }) => {
      const user = userEvent.setup();
      renderPage();

      await waitFor(() => {
        expect(
          screen.getByText(/Disponible:/),
        ).toBeInTheDocument();
      });

      await user.selectOptions(
        screen.getByRole("combobox", {
          name: "Monedas del intercambio",
        }),
        index,
      );

      await user.type(
        screen.getByLabelText(
          `Monto que entregás en ${from}`,
        ),
        amount,
      );

      await user.click(
        screen.getByRole("button", {
          name: "Ver vista previa",
        }),
      );

      expect(
        await screen.findByRole("button", {
          name: "Editar operación",
        }),
      ).toBeInTheDocument();

      expect(getExchangeQuote).toHaveBeenCalledWith(
        { from, to, amount },
        expect.any(AbortSignal),
      );

      expect(createExchange).not.toHaveBeenCalled();
    },
  );

  it("invierte las monedas y limpia el monto", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Disponible:/),
      ).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText(/Monto que entregás en ARS/),
      "1000",
    );

    await user.click(
      screen.getByRole("button", {
        name: /Invertir intercambio:/,
      }),
    );

    expect(
      screen.getByRole("combobox", {
        name: "Monedas del intercambio",
      }),
    ).toHaveValue("1");

    expect(
      screen.getByLabelText(/Monto que entregás en USD/),
    ).toHaveValue("");

    expect(getExchangeQuote).not.toHaveBeenCalled();
  });

  it("rechaza un monto de BTC superior al saldo", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Disponible:/),
      ).toBeInTheDocument();
    });

    await user.selectOptions(
      screen.getByRole("combobox", {
        name: "Monedas del intercambio",
      }),
      "3",
    );

    await user.type(
      screen.getByLabelText(/Monto que entregás en BTC/),
      "22",
    );

    await user.click(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "El monto supera tu saldo disponible.",
    );

    expect(getExchangeQuote).not.toHaveBeenCalled();
    expect(createExchange).not.toHaveBeenCalled();
  });

  it("confirma el intercambio y vuelve a consultar los saldos", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Disponible:/),
      ).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText(/Monto que entregás en ARS/),
      "1000",
    );

    await user.click(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    );

    expect(
      await screen.findByRole("button", {
        name: "Confirmar intercambio",
      }),
    ).toBeDisabled();

    await user.click(screen.getByRole("checkbox"));

    await user.click(
      screen.getByRole("button", {
        name: "Confirmar intercambio",
      }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Intercambio realizado",
      }),
    ).toBeInTheDocument();

    expect(createExchange).toHaveBeenCalledTimes(1);

    expect(createExchange).toHaveBeenCalledWith({
      from: "ARS",
      to: "USD",
      amount: "1000",
      idempotency_key: expect.any(String),
    });

    await waitFor(() => {
      expect(getWallet).toHaveBeenCalledTimes(2);
    });
  });

  it("muestra un error si no puede consultar la billetera", async () => {
    vi.mocked(getWallet).mockRejectedValue(
      new Error("Servicio no disponible"),
    );

    renderPage();

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "No pudimos actualizar tu saldo.",
    );

    expect(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    ).toBeDisabled();

    expect(
      screen.getByRole("button", {
        name: "Reintentar carga de saldo",
      }),
    ).toBeEnabled();
  });
});