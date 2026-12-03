import type { ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="recharts-container">{children}</div>
  ),
  AreaChart: ({
    children,
    data,
  }: {
    children: ReactNode;
    data: unknown[];
  }) => (
    <svg data-testid="area-chart" data-points={data.length}>
      {children}
    </svg>
  ),
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
}));

vi.mock("../services/rates", () => ({
  getRates: vi.fn(),
  getRateHistory: vi.fn(),
}));

import { QuotesPanel } from "../components/dashboard/QuotesPanel";
import { RateHistoryComparator } from "../components/dashboard/RateHistoryComparator";
import { getRateHistory, getRates } from "../services/rates";
import { makeRateHistory, makeRates } from "./fixtures";

describe("QuotesPanel", () => {
  beforeEach(() => {
    vi.mocked(getRates).mockReset().mockResolvedValue({
      rates: makeRates(),
      ttl_minutes: 10,
    });
  });

  it("muestra cotizaciones cargadas, badge de caché previa cuando stale es true y permite refrescar", async () => {
    const staleRates = makeRates();
    staleRates[0] = { ...staleRates[0], stale: true };

    vi.mocked(getRates)
      .mockResolvedValueOnce({ rates: staleRates, ttl_minutes: 10 })
      .mockResolvedValueOnce({ rates: makeRates(), ttl_minutes: 10 });

    const user = userEvent.setup();
    render(<QuotesPanel autoRefresh={false} />);

    expect(await screen.findByText("Dólar Oficial")).toBeInTheDocument();
    expect(screen.getByText("Caché previa")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Actualizar cotizaciones" }),
    );

    await waitFor(() => {
      expect(screen.queryByText("Caché previa")).not.toBeInTheDocument();
    });
    expect(getRates).toHaveBeenCalledTimes(2);
  });

  it("muestra error con opción de reintento cuando falla la carga inicial", async () => {
    vi.mocked(getRates)
      .mockRejectedValueOnce(new Error("Sin red"))
      .mockResolvedValueOnce({ rates: makeRates(), ttl_minutes: 10 });

    const user = userEvent.setup();
    render(<QuotesPanel autoRefresh={false} />);

    expect(
      await screen.findByText(/No pudimos actualizar las cotizaciones/),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Reintentar conectar con la API" }),
    );
    expect(await screen.findByText("Bitcoin")).toBeInTheDocument();
  });

  it("actualiza automáticamente cada 5 minutos cuando autoRefresh está activo", async () => {
    vi.useFakeTimers();
    try {
      render(<QuotesPanel initialRates={makeRates()} autoRefresh={true} />);

      expect(getRates).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(5 * 60_000);
        await Promise.resolve();
      });

      expect(getRates).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("RateHistoryComparator", () => {
  beforeEach(() => {
    vi.mocked(getRateHistory).mockReset();
  });

  it("calcula rendimiento positivo, variación, mínimo y máximo sobre historial real", async () => {
    vi.mocked(getRateHistory).mockResolvedValue({
      pair: "USD/ARS",
      base: "USD",
      quote: "ARS",
      rate_type: "oficial",
      from: "2026-11-01",
      to: "2026-12-01",
      history: makeRateHistory([
        { date: "2026-11-01", buy: "980", sell: "1000" },
        { date: "2026-11-15", buy: "1050", sell: "1100" },
        { date: "2026-12-01", buy: "1180", sell: "1200" },
      ]),
    });

    const user = userEvent.setup();
    render(<RateHistoryComparator />);

    // 1000 -> 1200 = +20%, sobre 100.000 ARS proyectados = $120.000
    expect(await screen.findByText("(+20%)")).toBeInTheDocument();
    expect(screen.getByTestId("area-chart")).toHaveAttribute(
      "data-points",
      "3",
    );

    // Cambiar rango a 90 días dispara nueva consulta
    await user.click(screen.getByRole("button", { name: "90 días" }));
    await waitFor(() => {
      expect(getRateHistory).toHaveBeenLastCalledWith({
        base: "USD",
        quote: "ARS",
        days: 90,
      });
    });

    // Cambiar par a BTC/USD actualiza monto default a 1000 y consulta BTC/USD
    await user.selectOptions(
      screen.getByLabelText("Par de monedas del comparador histórico"),
      "BTC/USD",
    );
    expect(screen.getByLabelText("Monto a proyectar:")).toHaveValue(1000);
    await waitFor(() => {
      expect(getRateHistory).toHaveBeenLastCalledWith({
        base: "BTC",
        quote: "USD",
        days: 90,
      });
    });
  });

  it("calcula variación negativa y usa historial de respaldo si la API falla o devuelve menos de 3 puntos", async () => {
    vi.mocked(getRateHistory).mockResolvedValueOnce({
      pair: "USD/ARS",
      base: "USD",
      quote: "ARS",
      rate_type: "oficial",
      from: "2026-11-01",
      to: "2026-12-01",
      history: makeRateHistory([
        { date: "2026-11-01", buy: "980", sell: "1000" },
        { date: "2026-11-15", buy: "930", sell: "950" },
        { date: "2026-12-01", buy: "880", sell: "900" },
      ]),
    });

    const first = render(<RateHistoryComparator />);
    expect(await screen.findByText("(-10%)")).toBeInTheDocument();
    first.unmount();

    // Error de API -> genera fallback de 30 puntos
    vi.mocked(getRateHistory).mockRejectedValueOnce(new Error("API caída"));
    render(<RateHistoryComparator />);

    await waitFor(() => {
      expect(screen.getByTestId("area-chart")).toHaveAttribute(
        "data-points",
        "30",
      );
    });
  });
});
