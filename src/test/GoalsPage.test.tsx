import {
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import GoalsPage from "../pages/GoalsPage";
import { ApiError } from "../services/api";
import {
  createGoal,
  getGoals,
  updateGoal,
  type ActiveSavingsGoal,
} from "../services/goals";
import { getWalletSummary } from "../services/summary";
import {
  goalsResponse,
  makeGoal,
  summaryResponse,
} from "./fixtures";

vi.mock("../services/goals", () => ({
  createGoal: vi.fn(),
  getGoals: vi.fn(),
  updateGoal: vi.fn(),
}));

vi.mock("../services/summary", () => ({
  getWalletSummary: vi.fn(),
}));

let savedGoal: ActiveSavingsGoal | null = null;

async function fillGoal(
  user: ReturnType<typeof userEvent.setup>,
  name = "Viaje",
  target = "1000",
) {
  const nameInput =
    screen.getByLabelText("Nombre de la meta");

  const targetInput =
    screen.getByLabelText("Objetivo en USD");

  await user.clear(nameInput);
  await user.type(nameInput, name);
  await user.clear(targetInput);
  await user.type(targetInput, target);
}

describe("Metas de ahorro", () => {
  beforeEach(() => {
    savedGoal = null;

    vi.mocked(getGoals)
      .mockReset()
      .mockImplementation(async () =>
        goalsResponse(savedGoal),
      );

    vi.mocked(getWalletSummary)
      .mockReset()
      .mockResolvedValue(summaryResponse());

    vi.mocked(createGoal)
      .mockReset()
      .mockImplementation(async (params) => {
        savedGoal = makeGoal(params);

        return { goal: savedGoal };
      });

    vi.mocked(updateGoal)
      .mockReset()
      .mockImplementation(async (id, params) => {
        savedGoal = makeGoal({
          ...savedGoal,
          ...params,
          id,
        });

        return { goal: savedGoal };
      });
  });

  it("muestra un estado vacío y permite crear la primera meta", async () => {
    render(<GoalsPage />);

    expect(
      await screen.findByText(
        /Todavía no tenés una meta activa/,
      ),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Crear meta",
        }),
      ).toBeEnabled();
    });

    expect(
      screen.queryByRole("progressbar"),
    ).not.toBeInTheDocument();
  });

  it("valida los campos antes de enviar una meta", async () => {
    const user = userEvent.setup();
    render(<GoalsPage />);

    const createButton =
      await screen.findByRole("button", {
        name: "Crear meta",
      });

    await waitFor(() => {
      expect(createButton).toBeEnabled();
    });

    await user.click(createButton);

    expect(
      screen.getByText(
        "Ingresá un nombre para tu meta.",
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        /Ingresá un objetivo en USD, sin separadores/,
      ),
    ).toBeInTheDocument();

    expect(createGoal).not.toHaveBeenCalled();
  });

  it("crea la meta y la recupera al volver a abrir la página", async () => {
    const user = userEvent.setup();
    const firstRender = render(<GoalsPage />);

    const createButton =
      await screen.findByRole("button", {
        name: "Crear meta",
      });

    await waitFor(() => {
      expect(createButton).toBeEnabled();
    });

    await fillGoal(user, "Viaje", "1000,50");
    await user.click(createButton);

    expect(
      await screen.findByText(
        "Meta creada correctamente.",
      ),
    ).toBeInTheDocument();

    expect(createGoal).toHaveBeenCalledWith({
      name: "Viaje",
      target_usd: "1000.50",
    });

    firstRender.unmount();
    render(<GoalsPage />);

    expect(
      await screen.findByRole("heading", {
        name: "Viaje",
      }),
    ).toBeInTheDocument();

    expect(createGoal).toHaveBeenCalledTimes(1);
  });

  it("edita una meta existente usando su identificador", async () => {
    savedGoal = makeGoal();
    const id = savedGoal.id;

    const user = userEvent.setup();
    render(<GoalsPage />);

    const editButton =
      await screen.findByRole("button", {
        name: "Editar meta",
      });

    await waitFor(() => {
      expect(editButton).toBeEnabled();
    });

    await user.click(editButton);
    await fillGoal(user, "Fondo actualizado", "2000");

    await user.click(
      screen.getByRole("button", {
        name: "Guardar cambios",
      }),
    );

    expect(
      await screen.findByText(
        "Meta actualizada correctamente.",
      ),
    ).toBeInTheDocument();

    expect(updateGoal).toHaveBeenCalledWith(id, {
      name: "Fondo actualizado",
      target_usd: "2000.00",
    });

    expect(createGoal).not.toHaveBeenCalled();
  });

  it("calcula el progreso sin ARS y sin asumir paridad de USDT", async () => {
    savedGoal = makeGoal({
      target_usd: "1000.00",
    });

    render(<GoalsPage />);

    const progress =
      await screen.findByRole("progressbar");

    // USD 100 + USDT valuado en USD 195 + BTC 0 = USD 295.
    // El equivalente de ARS no se considera para la meta.
    expect(progress).toHaveAttribute(
      "aria-valuenow",
      "29.5",
    );

    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "29,50 por ciento del objetivo",
    );
  });

  it("limita la barra al 100 % cuando supera el objetivo", async () => {
    savedGoal = makeGoal({
      target_usd: "100.00",
    });

    render(<GoalsPage />);

    const progress =
      await screen.findByRole("progressbar");

    expect(progress).toHaveAttribute(
      "aria-valuenow",
      "100",
    );

    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "295,00 por ciento del objetivo",
    );
  });

  it("muestra el error de carga sin presentar una cuenta vacía", async () => {
    vi.mocked(getGoals).mockRejectedValue(
      new Error("No disponible"),
    );

    render(<GoalsPage />);

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "No pudimos consultar tus metas.",
    );

    expect(
      screen.queryByRole("button", {
        name: "Crear meta",
      }),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText(
        /Todavía no tenés una meta activa/,
      ),
    ).not.toBeInTheDocument();
  });

  it("conserva la meta si falla la valuación", async () => {
    savedGoal = makeGoal();

    vi.mocked(getWalletSummary).mockRejectedValue(
      new ApiError("Sin cotizaciones", 503),
    );

    render(<GoalsPage />);

    expect(
      await screen.findByRole("heading", {
        name: "Fondo de emergencia",
      }),
    ).toBeInTheDocument();

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "Tu meta guardada no se modifica.",
    );

    expect(
      screen.queryByRole("progressbar"),
    ).not.toBeInTheDocument();

    expect(createGoal).not.toHaveBeenCalled();
    expect(updateGoal).not.toHaveBeenCalled();
  });

  it("maneja el conflicto 409 sin anunciar una creación exitosa", async () => {
    vi.mocked(createGoal).mockImplementationOnce(
      async () => {
        savedGoal = makeGoal({
          name: "Meta creada desde otra pestaña",
        });

        throw new ApiError(
          "Ya tenés una meta activa.",
          409,
        );
      },
    );

    const user = userEvent.setup();
    render(<GoalsPage />);

    const createButton =
      await screen.findByRole("button", {
        name: "Crear meta",
      });

    await waitFor(() => {
      expect(createButton).toBeEnabled();
    });

    await fillGoal(user);
    await user.click(createButton);

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "La meta cambió o ya existe una meta activa.",
    );

    expect(
      await screen.findByRole("heading", {
        name: "Meta creada desde otra pestaña",
      }),
    ).toBeInTheDocument();

    expect(
      screen.queryByText(
        "Meta creada correctamente.",
      ),
    ).not.toBeInTheDocument();
  });
});