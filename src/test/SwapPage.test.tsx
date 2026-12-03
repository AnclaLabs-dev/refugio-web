import {
  fireEvent,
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
      <SwapPage />
    </MemoryRouter>,
  );
}

async function waitForWallet() {
  await waitFor(() => {
    expect(
      screen.getByText(/Disponible:/),
    ).toBeInTheDocument();
  });
}

async function requestPreview() {
  const user = userEvent.setup();

  await waitForWallet();

  await user.type(
    screen.getByLabelText(/Monto que entregás en ARS/),
    "1000",
  );

  await user.click(
    screen.getByRole("button", {
      name: "Ver vista previa",
    }),
  );

  return user;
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

  it("no muestra errores al entrar con el campo vacío", async () => {
    renderPage();
    await waitForWallet();

    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    ).toBeDisabled();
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
      await waitForWallet();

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

  it.each([
    {
      amount: "0",
      message: "El monto debe ser mayor que cero.",
    },
    {
      amount: "-1",
      message: "Ingresá un monto válido",
    },
    {
      amount: "abc",
      message: "Ingresá un monto válido",
    },
    {
      amount: "1,2.3",
      message: "Ingresá un monto válido",
    },
    {
      amount: "1.234",
      message: "ARS admite hasta 2 decimales.",
    },
  ])(
    "valida '$amount' mientras se escribe",
    async ({ amount, message }) => {
      const user = userEvent.setup();
      renderPage();
      await waitForWallet();

      const input = screen.getByLabelText(
        /Monto que entregás en ARS/,
      );

      await user.type(input, amount);

      expect(
        screen.getByRole("alert"),
      ).toHaveTextContent(message);

      expect(input).toHaveAttribute(
        "aria-invalid",
        "true",
      );

      expect(
        screen.getByRole("button", {
          name: "Ver vista previa",
        }),
      ).toBeDisabled();

      expect(getExchangeQuote).not.toHaveBeenCalled();
      expect(createExchange).not.toHaveBeenCalled();
    },
  );

  it("invierte las monedas y limpia el monto y el error", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    await user.type(
      screen.getByLabelText(/Monto que entregás en ARS/),
      "100001",
    );

    expect(
      screen.getByRole("alert"),
    ).toHaveTextContent(
      "El monto supera tu saldo disponible.",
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

    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    ).toBeDisabled();

    expect(getExchangeQuote).not.toHaveBeenCalled();
  });

  it("detecta saldo insuficiente de BTC sin enviar consultas", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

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

    expect(
      screen.getByRole("alert"),
    ).toHaveTextContent(
      "El monto supera tu saldo disponible.",
    );

    expect(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    ).toBeDisabled();

    expect(getExchangeQuote).not.toHaveBeenCalled();
    expect(createExchange).not.toHaveBeenCalled();
  });

  it.each([
    {
      index: "0",
      currency: "ARS",
      exact: "100000.00",
      excess: "100000.01",
    },
    {
      index: "1",
      currency: "USD",
      exact: "100.00",
      excess: "100.01",
    },
    {
      index: "2",
      currency: "USDT",
      exact: "50.000000",
      excess: "50.000001",
    },
    {
      index: "3",
      currency: "BTC",
      exact: "0.01000000",
      excess: "0.01000001",
    },
  ])(
    "permite el saldo exacto de $currency y rechaza su exceso mínimo",
    async ({ index, currency, exact, excess }) => {
      const user = userEvent.setup();
      renderPage();
      await waitForWallet();

      await user.selectOptions(
        screen.getByRole("combobox", {
          name: "Monedas del intercambio",
        }),
        index,
      );

      const input = screen.getByLabelText(
        `Monto que entregás en ${currency}`,
      );

      const button = screen.getByRole("button", {
        name: "Ver vista previa",
      });

      await user.type(input, exact);

      expect(button).toBeEnabled();
      expect(
        screen.queryByRole("alert"),
      ).not.toBeInTheDocument();

      await user.clear(input);
      await user.type(input, excess);

      expect(button).toBeDisabled();

      expect(
        screen.getByRole("alert"),
      ).toHaveTextContent(
        "El monto supera tu saldo disponible.",
      );

      expect(getExchangeQuote).not.toHaveBeenCalled();
    },
  );

  it("elimina el error al corregir el importe o vaciar el campo", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    const input = screen.getByLabelText(
      /Monto que entregás en ARS/,
    );

    const button = screen.getByRole("button", {
      name: "Ver vista previa",
    });

    await user.type(input, "0");
    expect(screen.getByRole("alert")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "25");

    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();
    expect(button).toBeEnabled();

    await user.clear(input);
    await user.tab();

    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();
    expect(button).toBeDisabled();
  });

  it("normaliza la coma decimal antes de consultar", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    await user.type(
      screen.getByLabelText(/Monto que entregás en ARS/),
      "10,25",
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
      {
        from: "ARS",
        to: "USD",
        amount: "10.25",
      },
      expect.any(AbortSignal),
    );
  });

  it("permite completar una coma decimal sin error prematuro", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    const input = screen.getByLabelText(
      /Monto que entregás en ARS/,
    );

    const button = screen.getByRole("button", {
      name: "Ver vista previa",
    });

    await user.type(input, "10,");

    expect(button).toBeDisabled();
    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();

    await user.tab();

    expect(
      screen.getByRole("alert"),
    ).toHaveTextContent("Ingresá un monto válido");

    await user.type(input, "25");

    expect(input).toHaveValue("10,25");
    expect(button).toBeEnabled();

    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();
  });

  it("mantiene la validación al enviar directamente el formulario", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    const input = screen.getByLabelText(
      /Monto que entregás en ARS/,
    );

    await user.type(input, "0");

    const form = input.closest("form");

    if (!form) {
      throw new Error("No se encontró el formulario.");
    }

    fireEvent.submit(form);

    expect(
      screen.getByRole("alert"),
    ).toHaveTextContent(
      "El monto debe ser mayor que cero.",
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
        name: "Confirmar intercambio",
      }),
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    ).toBeEnabled();

    expect(createExchange).not.toHaveBeenCalled();
  });

  it("no permite confirmar una cotización desactualizada", async () => {
    vi.mocked(getExchangeQuote).mockResolvedValue({
      quote: makeQuote({
        from_currency: "ARS",
        to_currency: "USD",
        stale: true,
      }),
    });

    renderPage();
    await requestPreview();

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(/desactualizada/);

    expect(
      screen.getByRole("button", {
        name: "Confirmar intercambio",
      }),
    ).toBeDisabled();

    expect(createExchange).not.toHaveBeenCalled();
  });

  it("confirma el intercambio y vuelve a consultar los saldos", async () => {
    renderPage();

    const user = await requestPreview();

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

    expect(
      screen.getByText("El intercambio se completó correctamente."),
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

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).toBeNull();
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
        name: "Confirmar intercambio",
      }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "La clave ya fue utilizada en otra operación.",
    );

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).toBeNull();

    expect(
      screen.queryByRole("heading", {
        name: "Intercambio realizado",
      }),
    ).not.toBeInTheDocument();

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
        name: "Confirmar intercambio",
      }),
    );

    const retryButton = await screen.findByRole("button", {
      name: "Recuperar resultado o reintentar",
    });

    expect(
      screen.getByRole("heading", {
        name: "Intercambio pendiente de respuesta",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByText(/antes de iniciar otro intercambio\./),
    ).toBeInTheDocument();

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
      name: "Intercambio realizado",
    });

    expect(createExchange).toHaveBeenCalledTimes(2);

    expect(
      vi.mocked(createExchange).mock.calls[1][0],
    ).toEqual(firstOperation);

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).toBeNull();
  });

  it("muestra Operación recuperada si replayed es true y bloquea confirmación si sessionStorage no está disponible", async () => {
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("Storage blocked");
      });

    renderPage();
    const user = await requestPreview();
    await user.click(await screen.findByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: "Confirmar intercambio" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Habilitá el almacenamiento de la pestaña/,
    );
    expect(createExchange).not.toHaveBeenCalled();
    spy.mockRestore();

    vi.mocked(createExchange).mockImplementationOnce(async (op) => ({
      ...makeExchangeResult(op),
      replayed: true,
    }));

    await user.click(
      screen.getByRole("button", { name: "Confirmar intercambio" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Operación recuperada" }),
    ).toBeInTheDocument();
  });
});