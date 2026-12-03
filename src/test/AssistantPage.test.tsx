import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import AssistantPage from "../pages/AssistantPage";
import { ApiError } from "../services/api";
import { sendChatMessage } from "../services/chat";

vi.mock("../services/chat", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../services/chat")>();

  return {
    ...actual,
    sendChatMessage: vi.fn(),
  };
});

async function sendUserMessage(
  user: ReturnType<typeof userEvent.setup>,
  text = "¿Cómo están las cotizaciones hoy?",
) {
  const input = screen.getByLabelText("Tu consulta financiera");
  await user.type(input, text);
  await user.click(screen.getByRole("button", { name: "Enviar" }));

  expect(
    await screen.findByText("El dólar MEP cotiza estable hoy."),
  ).toBeInTheDocument();
}

describe("Asistente Refugio", () => {
  beforeEach(() => {
    vi.mocked(sendChatMessage)
      .mockReset()
      .mockResolvedValue({
        message: "El dólar MEP cotiza estable hoy.",
        type: "answer",
        suggestions: ["¿Cómo ahorro en dólares?"],
      });
  });

  it("deshabilita Reiniciar chat hasta que el usuario envíe un mensaje", () => {
    render(<AssistantPage />);

    const resetButton = screen.getByRole("button", {
      name: "Reiniciar chat",
    });

    expect(resetButton).toBeDisabled();
  });

  it("abre el modal de confirmación sin usar window.confirm al reiniciar", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockImplementation(() => true);

    render(<AssistantPage />);

    await sendUserMessage(user);

    const resetButton = screen.getByRole("button", {
      name: "Reiniciar chat",
    });
    expect(resetButton).toBeEnabled();

    await user.click(resetButton);

    expect(confirmSpy).not.toHaveBeenCalled();

    const dialog = screen.getByRole("dialog", {
      name: "¿Reiniciar conversación?",
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();

    confirmSpy.mockRestore();
  });

  it("conserva la conversación al cancelar desde el botón, Escape o el fondo", async () => {
    const user = userEvent.setup();

    render(<AssistantPage />);

    await sendUserMessage(user, "Hola asistente");

    const resetButton = screen.getByRole("button", {
      name: "Reiniciar chat",
    });

    // Cancelar con el botón
    await user.click(resetButton);
    const dialog = screen.getByRole("dialog", {
      name: "¿Reiniciar conversación?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Hola asistente")).toBeInTheDocument();
    expect(resetButton).toHaveFocus();

    // Cancelar con tecla Escape
    await user.click(resetButton);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Hola asistente")).toBeInTheDocument();

    // Cancelar haciendo clic en el backdrop
    await user.click(resetButton);
    const backdrop = screen.getByRole("dialog").parentElement;
    expect(backdrop).not.toBeNull();
    await user.click(backdrop!);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Hola asistente")).toBeInTheDocument();
  });

  it("reinicia el chat, deshabilita el botón y enfoca el campo al confirmar", async () => {
    const user = userEvent.setup();

    render(<AssistantPage />);

    await sendUserMessage(user, "Consulta para reiniciar");

    const resetButton = screen.getByRole("button", {
      name: "Reiniciar chat",
    });
    await user.click(resetButton);

    const dialog = screen.getByRole("dialog", {
      name: "¿Reiniciar conversación?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Reiniciar chat" }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Consulta para reiniciar"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("El dólar MEP cotiza estable hoy."),
    ).not.toBeInTheDocument();
    expect(resetButton).toBeDisabled();
    expect(
      screen.getByLabelText("Tu consulta financiera"),
    ).toHaveFocus();

    const stored = sessionStorage.getItem(
      "refugio_chat_session_test-user",
    );
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored!)).toHaveLength(1);
  });

  it("envía al pulsar Enter, permite salto de línea con Shift+Enter y permite elegir sugerencias", async () => {
    const user = userEvent.setup();
    render(<AssistantPage />);

    const input = screen.getByLabelText("Tu consulta financiera");
    await user.type(input, "Línea 1{Shift>}{Enter}{/Shift}Línea 2");
    expect(sendChatMessage).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");
    expect(
      await screen.findByText("El dólar MEP cotiza estable hoy."),
    ).toBeInTheDocument();

    // Sugerencia devuelta por el asistente
    const suggestionBtn = screen.getByRole("button", {
      name: "¿Cómo ahorro en dólares?",
    });
    await user.click(suggestionBtn);

    expect(sendChatMessage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(sendChatMessage).mock.calls[1][0]).toBe(
      "¿Cómo ahorro en dólares?",
    );
  });

  it("activa cuenta regresiva ante HTTP 429, bloquea el envío y se rehabilita al llegar a cero", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(sendChatMessage).mockRejectedValueOnce(
        new ApiError("Límite de consultas alcanzado", 429, 3),
      );

      render(<AssistantPage />);

      const input = screen.getByLabelText("Tu consulta financiera");
      fireEvent.change(input, { target: { value: "Hola" } });
      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));

      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.getByText("Límite de consultas alcanzado")).toBeInTheDocument();
      expect(input).toBeDisabled();
      expect(input).toHaveAttribute(
        "placeholder",
        "Esperando 3s para poder enviar...",
      );

      act(() => {
        vi.advanceTimersByTime(3000);
      });

      expect(input).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("excluye mensajes de error del historial enviado en consultas posteriores y tolera sessionStorage corrupto", async () => {
    sessionStorage.setItem("refugio_chat_session_test-user", "{corrupto");

    vi.mocked(sendChatMessage)
      .mockRejectedValueOnce(new ApiError("Error temporal", 503))
      .mockResolvedValueOnce({
        message: "Segunda respuesta",
        type: "answer",
        suggestions: [],
      });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<AssistantPage />);

    const input = screen.getByLabelText("Tu consulta financiera");
    await user.type(input, "Primer intento");
    await user.click(screen.getByRole("button", { name: "Enviar" }));

    expect(await screen.findByText("Error temporal")).toBeInTheDocument();

    await user.type(input, "Segundo intento");
    await user.click(screen.getByRole("button", { name: "Enviar" }));

    expect(await screen.findByText("Segunda respuesta")).toBeInTheDocument();

    const secondCallHistory = vi.mocked(sendChatMessage).mock.calls[1][1] ?? [];
    expect(
      secondCallHistory.some((item) => item.content === "Error temporal"),
    ).toBe(false);

    warnSpy.mockRestore();
  });
});
