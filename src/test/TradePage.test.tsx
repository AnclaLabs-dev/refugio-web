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

import TradePage from "../pages/TradePage";
import { ApiError } from "../services/api";
import {
  createExchange,
  getExchangeQuote,
} from "../services/exchange";
import { getWallet } from "../services/wallet";
import {
  makeExchangeResult,
  makeQuote,
  PENDING_EXCHANGE_KEY,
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
      <TradePage />
    </MemoryRouter>,
  );
}

async function requestPreview(amount = "1000") {
  const user = userEvent.setup();

  await waitFor(() => {
    expect(
      screen.getByText(/Disponible:.*ARS/),
    ).toBeInTheDocument();
  });

  await user.type(
    screen.getByLabelText(/Monto que entregás en ARS/),
    amount,
  );

  await user.click(
    screen.getByRole("button", {
      name: "Ver vista previa",
    }),
  );

  return user;
}

describe("Comprar y vender", () => {
  beforeEach(() => {
    vi.mocked(getWallet)
      .mockReset()
      .mockResolvedValue(walletResponse());

    vi.mocked(getExchangeQuote)
      .mockReset()
      .mockResolvedValue({
        quote: makeQuote(),
      });

    vi.mocked(createExchange)
      .mockReset()
      .mockImplementation(async (operation) =>
        makeExchangeResult(operation),
      );
  });

  it("consulta una compra y muestra la vista previa", async () => {
    renderPage();

    await requestPreview();

    expect(getExchangeQuote).toHaveBeenCalledWith(
      {
        from: "ARS",
        to: "USDT",
        amount: "1000",
      },
      expect.any(AbortSignal),
    );

    expect(
      await screen.findByRole("button", {
        name: "Editar operación",
      }),
    ).toBeEnabled();

    expect(
      screen.getByRole("button", {
        name: "Confirmar conversión",
      }),
    ).toBeDisabled();

    expect(createExchange).not.toHaveBeenCalled();
  });

  it("cambia el origen y destino al seleccionar Vender", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(
      screen.getByRole("button", {
        name: "Vender",
      }),
    );

    expect(
      screen.getByRole("combobox", {
        name: /Entregás/,
      }),
    ).toHaveValue("USDT");

    expect(
      screen.getByRole("combobox", {
        name: /Recibís/,
      }),
    ).toHaveValue("ARS");

    expect(
      screen.getByLabelText(/Monto que entregás en USDT/),
    ).toBeInTheDocument();
  });

  it("rechaza un importe superior al saldo", async () => {
    renderPage();

    await requestPreview("100001");

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "El monto supera tu saldo disponible.",
    );

    expect(getExchangeQuote).not.toHaveBeenCalled();
    expect(createExchange).not.toHaveBeenCalled();
  });

  it("descarta la cotización al editar la operación", async () => {
    renderPage();

    const user = await requestPreview();

    await user.click(
      await screen.findByRole("button", {
        name: "Editar operación",
      }),
    );

    expect(
      screen.getByLabelText(/Monto que entregás en ARS/),
    ).toBeVisible();

    expect(
      screen.queryByRole("button", {
        name: "Confirmar conversión",
      }),
    ).not.toBeInTheDocument();

    expect(createExchange).not.toHaveBeenCalled();
  });

  it("no permite confirmar una cotización desactualizada", async () => {
    vi.mocked(getExchangeQuote).mockResolvedValue({
      quote: makeQuote({ stale: true }),
    });

    renderPage();
    await requestPreview();

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(/desactualizada/);

    expect(
      screen.getByRole("button", {
        name: "Confirmar conversión",
      }),
    ).toBeDisabled();

    expect(createExchange).not.toHaveBeenCalled();
  });

  it("confirma después de aceptar y actualiza los saldos", async () => {
    renderPage();

    const user = await requestPreview();

    await user.click(
      await screen.findByRole("checkbox"),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Confirmar conversión",
      }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Conversión realizada",
      }),
    ).toBeInTheDocument();

    expect(createExchange).toHaveBeenCalledTimes(1);

    expect(createExchange).toHaveBeenCalledWith({
      from: "ARS",
      to: "USDT",
      amount: "1000",
      idempotency_key: expect.any(String),
    });

    await waitFor(() => {
      expect(getWallet).toHaveBeenCalledTimes(2);
    });

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).toBeNull();
  });

  it("muestra el error 409 y descarta la solicitud rechazada", async () => {
    vi.mocked(createExchange).mockRejectedValueOnce(
      new ApiError(
        "La clave ya fue utilizada en otra operación.",
        409,
      ),
    );

    renderPage();

    const user = await requestPreview();

    await user.click(
      await screen.findByRole("checkbox"),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Confirmar conversión",
      }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "La clave ya fue utilizada en otra operación.",
    );

    expect(
      screen.queryByRole("heading", {
        name: "Conversión realizada",
      }),
    ).not.toBeInTheDocument();

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).toBeNull();

    expect(
      screen.queryByRole("button", {
        name: "Recuperar resultado o reintentar",
      }),
    ).not.toBeInTheDocument();
  });

  it("reintenta una respuesta incierta con los mismos datos y clave", async () => {
    vi.mocked(createExchange).mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );

    renderPage();

    const user = await requestPreview();

    await user.click(
      await screen.findByRole("checkbox"),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Confirmar conversión",
      }),
    );

    const retryButton = await screen.findByRole("button", {
      name: "Recuperar resultado o reintentar",
    });

    await waitFor(() => {
      expect(retryButton).toBeEnabled();
    });

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).not.toBeNull();

    const firstOperation =
      vi.mocked(createExchange).mock.calls[0][0];

    await user.click(retryButton);

    await screen.findByRole("heading", {
      name: "Conversión realizada",
    });

    expect(createExchange).toHaveBeenCalledTimes(2);

    expect(
      vi.mocked(createExchange).mock.calls[1][0],
    ).toEqual(firstOperation);

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).toBeNull();
  });
});