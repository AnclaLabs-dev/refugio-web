import {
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
});
