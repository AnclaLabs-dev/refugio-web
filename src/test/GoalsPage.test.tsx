import {
  fireEvent,
  render,
  screen,
  waitFor,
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

import GoalsPage from "../pages/GoalsPage";
import { ApiError } from "../services/api";
import {
  createGoal,
  getGoals,
  updateGoal,
  type ActiveSavingsGoal,
  type GoalProgress,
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

function makeServerProgress(
  overrides: Partial<GoalProgress> = {},
): GoalProgress {
  return {
    current_usd: "920.00",
    remaining_usd: "80.00",
    percent: "92.00",
    achieved: false,
    valued_at: "2026-11-30T12:00:00.000Z",
    stale: false,
    ...overrides,
  };
}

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
        savedGoal = makeGoal({
          ...params,
          progress: null,
        });

        return { goal: savedGoal };
      });

    vi.mocked(updateGoal)
      .mockReset()
      .mockImplementation(async (id, params) => {
        savedGoal = makeGoal({
          ...savedGoal,
          ...params,
          id,
          progress: null,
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

  it("muestra los pesos y su equivalente en USD", async () => {
    render(<GoalsPage />);

    const composition =
      await screen.findByRole("region", {
        name: "Composición de tus saldos valuados en USD",
      });

    expect(
      within(composition).getByText("ARS"),
    ).toBeInTheDocument();

    expect(
      within(composition).getByText(
        "1.000.000,00 ARS",
      ),
    ).toBeInTheDocument();

    expect(
      within(composition).getByText("US$ 625,00"),
    ).toBeInTheDocument();

    expect(
      within(composition).getByText("US$ 920,00"),
    ).toBeInTheDocument();
  });

  it("usa el progreso del servidor incluyendo el patrimonio en ARS", async () => {
    savedGoal = makeGoal({
      target_usd: "1000.00",
      progress: makeServerProgress(),
    });

    render(<GoalsPage />);

    const progress =
      await screen.findByRole("progressbar");

    expect(progress).toHaveAttribute(
      "aria-valuenow",
      "92",
    );

    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "92,00 por ciento del objetivo",
    );

    expect(
      screen.getByText(
        "Faltan US$ 80,00 para alcanzar el objetivo.",
      ),
    ).toBeInTheDocument();
  });

  it("respeta el progreso del servidor si tiene otra fecha de valuación", async () => {
    savedGoal = makeGoal({
      target_usd: "1000.00",
      progress: makeServerProgress({
        current_usd: "925.00",
        remaining_usd: "75.00",
        percent: "92.50",
        valued_at: "2026-11-30T12:01:00.000Z",
      }),
    });

    render(<GoalsPage />);

    const progress =
      await screen.findByRole("progressbar");

    // /wallet/summary informa 920, pero /goals informa 925
    // en una consulta posterior. No recalculamos la barra.
    expect(progress).toHaveAttribute(
      "aria-valuenow",
      "92.5",
    );

    expect(
      screen.getByText(
        "Faltan US$ 75,00 para alcanzar el objetivo.",
      ),
    ).toBeInTheDocument();
  });

  it("limita la barra al 100 % y conserva el porcentaje real del servidor", async () => {
    savedGoal = makeGoal({
      target_usd: "100.00",
      progress: makeServerProgress({
        remaining_usd: "0.00",
        percent: "920.00",
        achieved: true,
      }),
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
      "920,00 por ciento del objetivo",
    );

    expect(
      screen.getByText(
        "Tu ahorro de referencia alcanza o supera este objetivo.",
      ),
    ).toBeInTheDocument();
  });

  it("conserva la meta cuando el servidor no puede calcular el progreso", async () => {
    savedGoal = makeGoal({
      progress: null,
    });

    render(<GoalsPage />);

    expect(
      await screen.findByRole("heading", {
        name: "Fondo de emergencia",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByText(/El progreso no está disponible/),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("progressbar"),
    ).not.toBeInTheDocument();
  });

  it("avisa cuando el progreso usa cotizaciones desactualizadas", async () => {
    savedGoal = makeGoal({
      progress: makeServerProgress({
        stale: true,
      }),
    });

    render(<GoalsPage />);

    expect(
      await screen.findByText(
        /El progreso de la meta utiliza cotizaciones desactualizadas/,
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("progressbar"),
    ).toHaveAttribute("aria-valuenow", "92");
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

  it("mantiene el progreso de /goals si falla la composición de saldos", async () => {
    savedGoal = makeGoal({
      progress: makeServerProgress(),
    });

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
      screen.getByRole("progressbar"),
    ).toHaveAttribute("aria-valuenow", "92");

    expect(createGoal).not.toHaveBeenCalled();
    expect(updateGoal).not.toHaveBeenCalled();
  });

  it("maneja el conflicto 409 sin anunciar una creación exitosa", async () => {
    vi.mocked(createGoal).mockImplementationOnce(
      async () => {
        savedGoal = makeGoal({
          name: "Meta creada desde otra pestaña",
          progress: makeServerProgress(),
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

  it("valida tope máximo de objetivo, objetivo cero y nombre mayor a 100 caracteres", async () => {
    const user = userEvent.setup();
    render(<GoalsPage />);

    const createButton = await screen.findByRole("button", {
      name: "Crear meta",
    });
    await waitFor(() => expect(createButton).toBeEnabled());

    fireEvent.change(screen.getByLabelText("Nombre de la meta"), {
      target: { value: "a".repeat(101) },
    });
    await user.type(screen.getByLabelText("Objetivo en USD"), "0");
    await user.click(createButton);

    expect(screen.getByText("Usá hasta 100 caracteres.")).toBeInTheDocument();
    expect(
      screen.getByText("El objetivo debe ser mayor que cero."),
    ).toBeInTheDocument();

    await fillGoal(user, "Meta válida", "100000001");
    await user.click(createButton);

    expect(
      screen.getByText("El objetivo no puede superar US$ 100.000.000,00."),
    ).toBeInTheDocument();
    expect(createGoal).not.toHaveBeenCalled();
  });

  it("avisa cuando la composición usa cotizaciones desactualizadas y permite cancelar edición", async () => {
    savedGoal = makeGoal({ progress: makeServerProgress() });
    vi.mocked(getWalletSummary).mockResolvedValue({
      summary: {
        ...summaryResponse().summary,
        stale: true,
      },
    });

    const user = userEvent.setup();
    render(<GoalsPage />);

    expect(
      await screen.findByText(
        /La composición de saldos utiliza cotizaciones desactualizadas/,
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Editar meta" }));
    expect(screen.getByLabelText("Nombre de la meta")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Nombre de la meta")).not.toBeInTheDocument();
  });

  it("ignora un progreso del servidor con formato numérico inválido sin romper la pantalla", async () => {
    savedGoal = makeGoal({
      progress: makeServerProgress({
        percent: "NaN",
      }),
    });

    render(<GoalsPage />);

    expect(
      await screen.findByRole("heading", { name: "Fondo de emergencia" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});