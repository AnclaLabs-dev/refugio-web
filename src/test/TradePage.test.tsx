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

async function waitForWallet() {
  await waitFor(() => {
    expect(
      screen.getByText(/Disponible:.*ARS/),
    ).toBeInTheDocument();
  });
}

async function requestPreview(amount = "1000") {
  const user = userEvent.setup();

  await waitForWallet();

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
    "valida '$amount' mientras se escribe, sin enviar consultas",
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

  it("detecta saldo insuficiente antes de pulsar el botón", async () => {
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

    expect(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    ).toBeDisabled();

    expect(getExchangeQuote).not.toHaveBeenCalled();
  });

  it("permite el saldo exacto y rechaza un centavo adicional", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    const input = screen.getByLabelText(
      /Monto que entregás en ARS/,
    );

    const button = screen.getByRole("button", {
      name: "Ver vista previa",
    });

    await user.type(input, "100000.00");

    expect(button).toBeEnabled();
    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "100000.01");

    expect(button).toBeDisabled();

    expect(
      screen.getByRole("alert"),
    ).toHaveTextContent(
      "El monto supera tu saldo disponible.",
    );
  });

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

  it("permite completar una coma decimal sin un error prematuro", async () => {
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

  it("normaliza la coma decimal antes de consultar", async () => {
    renderPage();

    await requestPreview("10,25");

    expect(getExchangeQuote).toHaveBeenCalledWith(
      {
        from: "ARS",
        to: "USDT",
        amount: "10.25",
      },
      expect.any(AbortSignal),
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
    await waitForWallet();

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

  it("valida los ocho decimales de BTC sin perder precisión", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    await user.click(
      screen.getByRole("button", {
        name: "Vender",
      }),
    );

    await user.selectOptions(
      screen.getByRole("combobox", {
        name: /Entregás/,
      }),
      "BTC",
    );

    const input = screen.getByLabelText(
      /Monto que entregás en BTC/,
    );

    const button = screen.getByRole("button", {
      name: "Ver vista previa",
    });

    await user.type(input, "0.00000001");

    expect(button).toBeEnabled();
    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();

    await user.type(input, "1");

    expect(button).toBeDisabled();
    expect(
      screen.getByRole("alert"),
    ).toHaveTextContent(
      "BTC admite hasta 8 decimales.",
    );
  });

  it("limpia el monto y su error al cambiar el origen", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    await user.type(
      screen.getByLabelText(/Monto que entregás en ARS/),
      "100001",
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole("combobox", {
        name: /Entregás/,
      }),
      "USD",
    );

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