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
        name: "Confirmar compra",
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
        name: "Confirmar compra",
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
        name: "Confirmar compra",
      }),
    ).toBeDisabled();

    expect(createExchange).not.toHaveBeenCalled();
  });

  it("confirma después de aceptar y actualiza los saldos", async () => {
    renderPage();

    const user = await requestPreview();

    const checkbox = await screen.findByRole("checkbox");

    expect(checkbox.closest("label")).toHaveTextContent(
      "La compra se ejecuta con la cotización vigente al confirmar y puede variar.",
    );

    await user.click(checkbox);

    await user.click(
      screen.getByRole("button", {
        name: "Confirmar compra",
      }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Compra realizada",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByText("La compra se completó correctamente."),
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
        name: "Confirmar compra",
      }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "La clave ya fue utilizada en otra operación.",
    );

    expect(
      screen.queryByRole("heading", {
        name: "Compra realizada",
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
        name: "Confirmar compra",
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
      name: "Compra realizada",
    });

    expect(createExchange).toHaveBeenCalledTimes(2);

    expect(
      vi.mocked(createExchange).mock.calls[1][0],
    ).toEqual(firstOperation);

    expect(
      sessionStorage.getItem(PENDING_EXCHANGE_KEY),
    ).toBeNull();
  });

  it("muestra textos de venta al cotizar y confirmar una venta", async () => {
    vi.mocked(getExchangeQuote).mockResolvedValue({
      quote: makeQuote({
        from_currency: "USDT",
        from_amount: "10",
        to_currency: "ARS",
        to_amount: "15000.00",
        rate: "1500",
        type: "SELL",
      }),
    });

    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    await user.click(
      screen.getByRole("button", {
        name: "Vender",
      }),
    );

    await user.type(
      screen.getByLabelText(/Monto que entregás en USDT/),
      "10",
    );

    await user.click(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    );

    const checkbox = await screen.findByRole("checkbox");

    expect(checkbox.closest("label")).toHaveTextContent(
      "La venta se ejecuta con la cotización vigente al confirmar y puede variar.",
    );

    const confirmButton = screen.getByRole("button", {
      name: "Confirmar venta",
    });

    expect(confirmButton).toBeDisabled();

    await user.click(checkbox);
    await user.click(confirmButton);

    expect(
      await screen.findByRole("heading", {
        name: "Venta realizada",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByText("La venta se completó correctamente."),
    ).toBeInTheDocument();

    expect(
      screen.queryByText(/conversión/i),
    ).not.toBeInTheDocument();
  });

  it("muestra textos de venta al recuperar una venta pendiente tras recargar", async () => {
    sessionStorage.setItem(
      PENDING_EXCHANGE_KEY,
      JSON.stringify({
        from: "BTC",
        to: "ARS",
        amount: "0.001",
        idempotency_key: "pending-sell-key-1234",
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    await user.click(
      screen.getByRole("button", {
        name: "Recuperar resultado o reintentar",
      }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Venta realizada",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByText("La venta se completó correctamente."),
    ).toBeInTheDocument();
  });

  it("indica que la venta ya fue realizada si falla la recarga de saldos posterior", async () => {
    vi.mocked(getWallet)
      .mockResolvedValueOnce(walletResponse())
      .mockRejectedValueOnce(new Error("Network error"));

    vi.mocked(getExchangeQuote).mockResolvedValue({
      quote: makeQuote({
        from_currency: "USDT",
        from_amount: "10",
        to_currency: "ARS",
        to_amount: "15000.00",
        rate: "1500",
        type: "SELL",
      }),
    });

    const user = userEvent.setup();
    renderPage();
    await waitForWallet();

    await user.click(
      screen.getByRole("button", {
        name: "Vender",
      }),
    );

    await user.type(
      screen.getByLabelText(/Monto que entregás en USDT/),
      "10",
    );

    await user.click(
      screen.getByRole("button", {
        name: "Ver vista previa",
      }),
    );

    await user.click(await screen.findByRole("checkbox"));
    await user.click(
      screen.getByRole("button", {
        name: "Confirmar venta",
      }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "No pudimos actualizar tu saldo. La venta ya fue realizada; reintentá solo la consulta de saldos.",
    );
  });

  it("muestra Operación recuperada cuando replayed es true", async () => {
    vi.mocked(createExchange).mockImplementationOnce(async (operation) => ({
      ...makeExchangeResult(operation),
      replayed: true,
    }));

    renderPage();
    const user = await requestPreview();
    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Confirmar compra" }));

    expect(
      await screen.findByRole("heading", { name: "Operación recuperada" }),
    ).toBeInTheDocument();
  });

  it("aborta antes de llamar a createExchange si sessionStorage falla al guardar", async () => {
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });

    renderPage();
    const user = await requestPreview();
    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Confirmar compra" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Habilitá el almacenamiento de la pestaña/,
    );
    expect(createExchange).not.toHaveBeenCalled();

    spy.mockRestore();
  });

  it("conserva la operación pendiente ante error 503 en confirmación e ignora sessionStorage corrupto al montar", async () => {
    sessionStorage.setItem(PENDING_EXCHANGE_KEY, "{invalido");
    vi.mocked(createExchange).mockRejectedValueOnce(
      new ApiError("Sin cotizaciones", 503),
    );

    renderPage();
    const user = await requestPreview();
    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Confirmar compra" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Conservamos la operación para reintentar/,
    );
    expect(sessionStorage.getItem(PENDING_EXCHANGE_KEY)).not.toBeNull();
  });
});