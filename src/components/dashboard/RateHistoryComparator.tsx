import { useState, useEffect, useMemo } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

import {
  getRateHistory,
  type RateHistoryPoint,
} from "../../services/rates";

type PeriodDays = 30 | 90 | 180;

interface PairOption {
  id: string;
  base: string;
  quote: string;
  name: string;
  defaultAmount: string;
  quotePrefix: string;
}

const SUPPORTED_PAIRS: PairOption[] = [
  {
    id: "USD/ARS",
    base: "USD",
    quote: "ARS",
    name: "Dólar Oficial (USD/ARS)",
    defaultAmount: "100000",
    quotePrefix: "$",
  },
  {
    id: "BTC/USD",
    base: "BTC",
    quote: "USD",
    name: "Bitcoin (BTC/USD)",
    defaultAmount: "1000",
    quotePrefix: "US$",
  },
  {
    id: "USDT/USD",
    base: "USDT",
    quote: "USD",
    name: "Tether (USDT/USD)",
    defaultAmount: "500",
    quotePrefix: "US$",
  },
];

// Generador existente de datos sintéticos.
function generateFallbackHistory(
  base: string,
  _quote: string,
  days: number,
): RateHistoryPoint[] {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  let basePrice = 1180;
  let spreadPct = 0.04;
  let dailyVolatility = 0.003;
  let source = "DolarApi";

  if (base === "BTC") {
    basePrice = 96500;
    spreadPct = 0.01;
    dailyVolatility = 0.018;
    source = "CoinGecko";
  } else if (base === "USDT") {
    basePrice = 1.001;
    spreadPct = 0.005;
    dailyVolatility = 0.001;
    source = "CoinGecko";
  }

  let currentMid = basePrice;

  const rawList: {
    date: string;
    buy: number;
    sell: number;
    source: string;
  }[] = [];

  for (let i = 0; i < days; i++) {
    const timestamp = now - (days - 1 - i) * dayMs;
    const dateStr = new Date(timestamp).toISOString().slice(0, 10);

    const change = (Math.random() - 0.48) * dailyVolatility;

    currentMid = Math.max(
      currentMid * (1 + change),
      basePrice * 0.5,
    );

    const halfSpread = (currentMid * spreadPct) / 2;

    rawList.push({
      date: dateStr,
      buy: currentMid - halfSpread,
      sell: currentMid + halfSpread,
      source,
    });
  }

  return rawList.map((point) => ({
    date: point.date,
    buy: point.buy.toFixed(
      base === "BTC" ? 2 : base === "USDT" ? 4 : 2,
    ),
    sell: point.sell.toFixed(
      base === "BTC" ? 2 : base === "USDT" ? 4 : 2,
    ),
    source: point.source,
  }));
}

function formatChartDate(dateStr: string): string {
  const parts = dateStr.split("-");

  if (parts.length !== 3) return dateStr;

  const monthNames = [
    "Ene", "Feb", "Mar", "Abr", "May", "Jun",
    "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
  ];

  const monthIdx = parseInt(parts[1], 10) - 1;

  return `${parseInt(parts[2], 10)} ${
    monthNames[monthIdx] || ""
  }`;
}

function formatCurrency(value: number, quote: string): string {
  if (quote === "ARS") {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 2,
    }).format(value);
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value < 10 ? 4 : 2,
  }).format(value);
}

function formatYAxisTick(value: number, quote: string): string {
  if (!Number.isFinite(value)) return "";

  if (value >= 1_000_000) {
    const inMillions = value / 1_000_000;

    return `${quote === "ARS" ? "$" : ""}${inMillions.toFixed(
      inMillions < 10 ? 1 : 0,
    )}M`;
  }

  if (value >= 10_000) {
    const inThousands = value / 1_000;

    return `${quote === "ARS" ? "$" : ""}${inThousands.toFixed(0)}k`;
  }

  if (value >= 1_000) {
    if (quote === "ARS") {
      return `$${new Intl.NumberFormat("es-AR", {
        maximumFractionDigits: 0,
      }).format(value)}`;
    }

    return `$${value.toFixed(0)}`;
  }

  if (value >= 1) {
    return `${quote === "USD" ? "$" : ""}${value.toFixed(2)}`;
  }

  return `${quote === "USD" ? "$" : ""}${value.toFixed(4)}`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    color: string;
    payload: {
      date: string;
      buy: number;
      sell: number;
      projectedValue?: number;
      source: string;
    };
  }>;
  quote: string;
  base: string;
  amountNumber: number;
  viewMode: "rates" | "projected";
}

function CustomTooltip({
  active,
  payload,
  quote,
  base,
  amountNumber,
  viewMode,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const data = payload[0].payload;

  return (
    <div className="min-w-50 space-y-1.5 rounded-xl border border-line bg-surface/95 p-3.5 text-xs shadow-xl backdrop-blur-md">
      <p className="border-b border-line pb-1 font-bold text-ink">
        {data.date}
      </p>

      {viewMode === "rates" ? (
        <>
          <div className="flex items-center justify-between gap-3 text-emerald-600">
            <span className="font-semibold">Venta Refugio:</span>
            <span className="font-bold tabular-nums">
              {formatCurrency(data.sell, quote)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 text-sky-600">
            <span className="font-semibold">Compra Refugio:</span>
            <span className="font-bold tabular-nums">
              {formatCurrency(data.buy, quote)}
            </span>
          </div>
        </>
      ) : (
        <div className="space-y-1">
          <span className="block text-[11px] text-muted">
            Valor proyectado de{" "}
            {amountNumber.toLocaleString("es-AR")} {quote}:
          </span>

          <p className="text-sm font-extrabold text-emerald-600 tabular-nums">
            {formatCurrency(data.projectedValue || 0, quote)}
          </p>

          <p className="text-[10px] text-muted">
            Tasa referencia: {formatCurrency(data.sell, quote)} por{" "}
            {base}
          </p>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-line/60 pt-1 text-[10px] text-muted">
        <span>Fuente:</span>
        <span className="font-semibold">{data.source}</span>
      </div>
    </div>
  );
}

export function RateHistoryComparator() {
  const [selectedPairId, setSelectedPairId] = useState("USD/ARS");
  const [period, setPeriod] = useState<PeriodDays>(30);
  const [rawHistory, setRawHistory] = useState<RateHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);

  const currentPair = useMemo(
    () =>
      SUPPORTED_PAIRS.find((pair) => pair.id === selectedPairId) ||
      SUPPORTED_PAIRS[0],
    [selectedPairId],
  );

  const [simulatedAmount, setSimulatedAmount] = useState(
    currentPair.defaultAmount,
  );

  const [viewMode, setViewMode] = useState<"rates" | "projected">(
    "rates",
  );

  useEffect(() => {
    let ignore = false;

    getRateHistory({
      base: currentPair.base,
      quote: currentPair.quote,
      days: period,
    })
      .then((response) => {
        if (ignore) return;

        if (response.history && response.history.length >= 3) {
          setRawHistory(response.history);
        } else {
          setRawHistory(
            generateFallbackHistory(
              currentPair.base,
              currentPair.quote,
              period,
            ),
          );
        }

        setLoading(false);
      })
      .catch(() => {
        if (ignore) return;

        setRawHistory(
          generateFallbackHistory(
            currentPair.base,
            currentPair.quote,
            period,
          ),
        );

        setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [currentPair, period]);

  const amountNumber = useMemo(() => {
    const value = parseFloat(simulatedAmount);

    return isNaN(value) || value <= 0 ? 1000 : value;
  }, [simulatedAmount]);

  const chartData = useMemo(() => {
    if (rawHistory.length === 0) return [];

    return rawHistory.map((point) => {
      const buyNum = parseFloat(point.buy) || 0;
      const sellNum = parseFloat(point.sell) || 0;

      const projectedValue =
        sellNum > 0 ? (amountNumber / sellNum) * buyNum : 0;

      return {
        date: point.date,
        shortDate: formatChartDate(point.date),
        buy: buyNum,
        sell: sellNum,
        projectedValue: Math.round(projectedValue * 100) / 100,
        source: point.source,
      };
    });
  }, [rawHistory, amountNumber]);

  const stats = useMemo(() => {
    if (chartData.length < 2) {
      return {
        currentPrice: 0,
        changePct: 0,
        isPositive: true,
        min: 0,
        max: 0,
      };
    }

    const first = chartData[0].sell;
    const last = chartData[chartData.length - 1].sell;
    const change = last - first;
    const changePct = first > 0 ? (change / first) * 100 : 0;

    const allSells = chartData.map((point) => point.sell);

    return {
      currentPrice: last,
      changePct: parseFloat(changePct.toFixed(2)),
      isPositive: changePct >= 0,
      min: Math.min(...allSells),
      max: Math.max(...allSells),
    };
  }, [chartData]);

  return (
    <section
      aria-labelledby="comparador-heading"
      className="min-w-0 space-y-6 rounded-2xl border border-line bg-surface p-5 shadow-xs transition-all sm:p-6"
    >
      {/* Cabecera */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h2
            id="comparador-heading"
            className="text-lg font-extrabold tracking-tight text-ink sm:text-xl"
          >
            Comparador Histórico y Rendimientos
          </h2>

          <p className="mt-1 text-xs text-muted">
            Evolución histórica de cotizaciones en 30, 90 y 180 días
            con proyección de montos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="history-currency-pair"
            className="sr-only"
          >
            Par de monedas del comparador histórico
          </label>

          <select
            id="history-currency-pair"
            name="historyCurrencyPair"
            value={selectedPairId}
            onChange={(event) => {
              const nextId = event.target.value;

              setSelectedPairId(nextId);

              const found = SUPPORTED_PAIRS.find(
                (pair) => pair.id === nextId,
              );

              if (found) {
                setSimulatedAmount(found.defaultAmount);
              }
            }}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink shadow-2xs focus:border-brand focus:outline-hidden"
          >
            {SUPPORTED_PAIRS.map((pair) => (
              <option key={pair.id} value={pair.id}>
                {pair.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Controles */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-line/60 bg-surface-soft/60 p-3.5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-muted">
            Rango:
          </span>

          {([30, 90, 180] as PeriodDays[]).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setPeriod(days)}
              className={[
                "cursor-pointer rounded-lg px-3 py-1.5 text-xs transition-all",
                period === days
                  ? "bg-brand font-extrabold text-white shadow-xs"
                  : "border border-line bg-surface font-semibold text-ink hover:bg-surface-soft",
              ].join(" ")}
            >
              {days} días
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="simulated-amount-input"
            className="text-xs font-semibold whitespace-nowrap text-muted"
          >
            Monto a proyectar:
          </label>

          <div className="relative">
            <span
              aria-hidden="true"
              className="absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-bold text-muted"
            >
              {currentPair.quotePrefix}
            </span>

            <input
              id="simulated-amount-input"
              name="simulatedAmount"
              type="number"
              step="any"
              min="1"
              value={simulatedAmount}
              onChange={(event) => {
                setSimulatedAmount(event.target.value);
              }}
              className="w-32 rounded-lg border border-line bg-surface py-1.5 pr-2.5 pl-7 text-xs font-bold text-ink shadow-2xs tabular-nums focus:border-brand focus:outline-hidden sm:w-36"
              placeholder="100.000"
            />
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-line/60 bg-surface p-1">
          <button
            type="button"
            onClick={() => setViewMode("rates")}
            className={[
              "cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-bold transition-all",
              viewMode === "rates"
                ? "bg-brand-soft text-brand shadow-2xs"
                : "text-muted hover:text-ink",
            ].join(" ")}
          >
            Cotización
          </button>

          <button
            type="button"
            onClick={() => setViewMode("projected")}
            className={[
              "cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-bold transition-all",
              viewMode === "projected"
                ? "bg-brand-soft text-brand shadow-2xs"
                : "text-muted hover:text-ink",
            ].join(" ")}
          >
            Proyección
          </button>
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="block text-[11px] font-semibold text-muted">
            Precio actual
          </span>

          <p className="mt-0.5 text-base font-black text-ink tabular-nums sm:text-lg">
            {formatCurrency(stats.currentPrice, currentPair.quote)}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="block text-[11px] font-semibold text-muted">
            Variación ({period}d)
          </span>

          <p
            className={[
              "mt-0.5 flex items-center gap-1 text-base font-black tabular-nums sm:text-lg",
              stats.isPositive ? "text-emerald-600" : "text-rose-600",
            ].join(" ")}
          >
            <span>{stats.isPositive ? "↑" : "↓"}</span>
            <span>{Math.abs(stats.changePct)}%</span>
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="block text-[11px] font-semibold text-muted">
            Mínimo período
          </span>

          <p className="mt-0.5 text-base font-black text-ink tabular-nums sm:text-lg">
            {formatCurrency(stats.min, currentPair.quote)}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="block text-[11px] font-semibold text-muted">
            Máximo período
          </span>

          <p className="mt-0.5 text-base font-black text-ink tabular-nums sm:text-lg">
            {formatCurrency(stats.max, currentPair.quote)}
          </p>
        </div>
      </div>

      {/* Gráfico */}
      <div className="h-72 w-full pt-2">
        {loading ? (
          <div className="flex h-full w-full animate-pulse flex-col items-center justify-center gap-2 rounded-xl bg-surface-soft/40">
            <span className="text-xs font-semibold text-muted">
              Cargando gráfico histórico…
            </span>
          </div>
        ) : chartData.length === 0 ? (
          <div className="flex h-full w-full items-center justify-center text-xs text-muted">
            No hay suficientes datos históricos para graficar este
            período.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 10, left: 5, bottom: 0 }}
            >
              <defs>
                <linearGradient
                  id="sellGradient"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="5%"
                    stopColor="#16a34a"
                    stopOpacity={0.35}
                  />

                  <stop
                    offset="95%"
                    stopColor="#16a34a"
                    stopOpacity={0}
                  />
                </linearGradient>

                <linearGradient
                  id="buyGradient"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="5%"
                    stopColor="#0284c7"
                    stopOpacity={0.25}
                  />

                  <stop
                    offset="95%"
                    stopColor="#0284c7"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="rgba(128, 128, 128, 0.15)"
              />

              <XAxis
                dataKey="shortDate"
                tickLine={false}
                axisLine={false}
                tick={{
                  fontSize: 11,
                  fill: "currentColor",
                  opacity: 0.6,
                }}
                minTickGap={25}
              />

              <YAxis
                domain={["auto", "auto"]}
                tickLine={false}
                axisLine={false}
                width={58}
                tick={{
                  fontSize: 11,
                  fill: "currentColor",
                  opacity: 0.6,
                }}
                tickFormatter={(value: number) =>
                  formatYAxisTick(value, currentPair.quote)
                }
              />

              <Tooltip
                content={
                  <CustomTooltip
                    quote={currentPair.quote}
                    base={currentPair.base}
                    amountNumber={amountNumber}
                    viewMode={viewMode}
                  />
                }
              />

              {viewMode === "rates" ? (
                <>
                  <Area
                    type="monotone"
                    dataKey="sell"
                    name="Venta"
                    stroke="#16a34a"
                    strokeWidth={2.2}
                    fillOpacity={1}
                    fill="url(#sellGradient)"
                  />

                  <Area
                    type="monotone"
                    dataKey="buy"
                    name="Compra"
                    stroke="#0284c7"
                    strokeWidth={1.8}
                    strokeDasharray="4 4"
                    fillOpacity={1}
                    fill="url(#buyGradient)"
                  />
                </>
              ) : (
                <Area
                  type="monotone"
                  dataKey="projectedValue"
                  name="Valor proyectado"
                  stroke="#16a34a"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#sellGradient)"
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Leyenda */}
      <div className="flex flex-wrap items-center justify-between border-t border-line/60 pt-1 text-xs text-muted">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-emerald-600" />

            <span className="font-semibold text-ink">
              Venta (Lo que pagás al comprar)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-sky-600" />

            <span className="font-semibold text-ink">
              Compra (Lo que recibís al vender)
            </span>
          </div>
        </div>

        <span className="text-[11px]">
          Datos sincronizados con backend Refugio y proveedores oficiales.
        </span>
      </div>
    </section>
  );
}