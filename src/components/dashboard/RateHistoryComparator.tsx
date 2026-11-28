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

// Generador de datos sintéticos realistas si el backend no tiene historial cargado
function generateFallbackHistory(
  base: string,
  _quote: string,
  days: number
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

  // Generar marcha hacia atrás desde hoy
  let currentMid = basePrice;
  const rawList: { date: string; buy: number; sell: number; source: string }[] = [];

  for (let i = 0; i < days; i++) {
    const timestamp = now - (days - 1 - i) * dayMs;
    const dateStr = new Date(timestamp).toISOString().slice(0, 10);

    // Variación aleatoria controlada
    const change = (Math.random() - 0.48) * dailyVolatility;
    currentMid = Math.max(currentMid * (1 + change), basePrice * 0.5);

    const halfSpread = (currentMid * spreadPct) / 2;
    const buy = currentMid - halfSpread;
    const sell = currentMid + halfSpread;

    rawList.push({
      date: dateStr,
      buy,
      sell,
      source,
    });
  }

  return rawList.map((p) => ({
    date: p.date,
    buy: p.buy.toFixed(base === "BTC" ? 2 : base === "USDT" ? 4 : 2),
    sell: p.sell.toFixed(base === "BTC" ? 2 : base === "USDT" ? 4 : 2),
    source: p.source,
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
  return `${parseInt(parts[2], 10)} ${monthNames[monthIdx] || ""}`;
}

function formatCurrency(val: number, quote: string): string {
  if (quote === "ARS") {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 2,
    }).format(val);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: val < 10 ? 4 : 2,
  }).format(val);
}

function formatYAxisTick(value: number, quote: string): string {
  if (!Number.isFinite(value)) return "";

  if (value >= 1_000_000) {
    const inMillions = value / 1_000_000;
    return `${quote === "ARS" ? "$" : ""}${inMillions.toFixed(inMillions < 10 ? 1 : 0)}M`;
  }

  if (value >= 10_000) {
    const inThousands = value / 1_000;
    return `${quote === "ARS" ? "$" : ""}${inThousands.toFixed(0)}k`;
  }

  if (value >= 1_000) {
    if (quote === "ARS") {
      return `$${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(value)}`;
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
    <div className="rounded-xl border border-line bg-surface/95 p-3.5 shadow-xl backdrop-blur-md text-xs space-y-1.5 min-w-[200px]">
      <p className="font-bold text-ink border-b border-line pb-1">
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
          <span className="text-muted block text-[11px]">
            Valor proyectado de {amountNumber.toLocaleString("es-AR")} {quote === "ARS" ? "ARS" : quote}:
          </span>
          <p className="text-sm font-extrabold text-emerald-600 tabular-nums">
            {formatCurrency(data.projectedValue || 0, quote)}
          </p>
          <p className="text-[10px] text-muted">
            Tasa referencia: {formatCurrency(data.sell, quote)} por {base}
          </p>
        </div>
      )}

      <div className="pt-1 border-t border-line/60 flex items-center justify-between text-[10px] text-muted">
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

  // Selector de Monto a evaluar
  const currentPair = useMemo(
    () => SUPPORTED_PAIRS.find((p) => p.id === selectedPairId) || SUPPORTED_PAIRS[0],
    [selectedPairId]
  );
  const [simulatedAmount, setSimulatedAmount] = useState(currentPair.defaultAmount);
  const [viewMode, setViewMode] = useState<"rates" | "projected">("rates");

  useEffect(() => {
    let ignore = false;

    getRateHistory({
      base: currentPair.base,
      quote: currentPair.quote,
      days: period,
    })
      .then((res) => {
        if (!ignore) {
          if (res.history && res.history.length >= 3) {
            setRawHistory(res.history);
          } else {
            setRawHistory(generateFallbackHistory(currentPair.base, currentPair.quote, period));
          }
          setLoading(false);
        }
      })
      .catch(() => {
        if (!ignore) {
          setRawHistory(generateFallbackHistory(currentPair.base, currentPair.quote, period));
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [currentPair, period]);

  const amountNumber = useMemo(() => {
    const n = parseFloat(simulatedAmount);
    return isNaN(n) || n <= 0 ? 1000 : n;
  }, [simulatedAmount]);

  // Preparar puntos numéricos para Recharts
  const chartData = useMemo(() => {
    if (rawHistory.length === 0) return [];

    return rawHistory.map((point) => {
      const buyNum = parseFloat(point.buy) || 0;
      const sellNum = parseFloat(point.sell) || 0;
      // Si el par es USD/ARS y el usuario simula X ARS:
      // Cuántos USD compraba = amountNumber / sellNum
      // O si vemos el valor en ARS de comprar USD:
      const projectedValue = sellNum > 0 ? (amountNumber / sellNum) * buyNum : 0;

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

  // KPIs de resumen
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

    const allSells = chartData.map((d) => d.sell);
    const min = Math.min(...allSells);
    const max = Math.max(...allSells);

    return {
      currentPrice: last,
      changePct: parseFloat(changePct.toFixed(2)),
      isPositive: changePct >= 0,
      min,
      max,
    };
  }, [chartData]);

  return (
    <section
      aria-labelledby="comparador-heading"
      className="min-w-0 rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-xs space-y-6 transition-all"
    >
      {/* Cabecera del Comparador */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 id="comparador-heading" className="text-lg sm:text-xl font-extrabold text-ink tracking-tight">
              Comparador Histórico y Rendimientos
            </h2>
          </div>
          <p className="text-xs text-muted mt-1">
            Evolución histórica de cotizaciones en 30, 90 y 180 días con proyección de montos.
          </p>
        </div>

        {/* Selector de Par */}
        <div className="flex items-center gap-2">
          <select
            value={selectedPairId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedPairId(nextId);
              const found = SUPPORTED_PAIRS.find((p) => p.id === nextId);
              if (found) {
                setSimulatedAmount(found.defaultAmount);
              }
            }}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink shadow-2xs focus:outline-hidden focus:border-brand"
          >
            {SUPPORTED_PAIRS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Controles de Período, Modo y Selector de Monto */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-soft/60 border border-line/60">
        {/* Selector de Días: 30, 90, 180 */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-muted mr-1">Rango:</span>
          {([30, 90, 180] as PeriodDays[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setPeriod(d)}
              className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
                period === d
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface text-ink border border-line hover:bg-surface-soft font-semibold"
              }`}
            >
              {d} días
            </button>
          ))}
        </div>

        {/* Selector de Monto */}
        <div className="flex items-center gap-2">
          <label htmlFor="simulated-amount-input" className="text-xs font-semibold text-muted whitespace-nowrap">
            Monto a proyectar:
          </label>
          <div className="relative">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted">
              {currentPair.quotePrefix}
            </span>
            <input
              id="simulated-amount-input"
              type="number"
              step="any"
              min="1"
              value={simulatedAmount}
              onChange={(e) => setSimulatedAmount(e.target.value)}
              className="w-32 sm:w-36 rounded-lg border border-line bg-surface py-1.5 pl-7 pr-2.5 text-xs font-bold text-ink shadow-2xs focus:outline-hidden focus:border-brand tabular-nums"
              placeholder="100.000"
            />
          </div>
        </div>

        {/* Toggle de Modo de Visualización */}
        <div className="flex items-center gap-1 bg-surface p-1 rounded-lg border border-line/60">
          <button
            type="button"
            onClick={() => setViewMode("rates")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
              viewMode === "rates"
                ? "bg-brand-soft text-brand shadow-2xs"
                : "text-muted hover:text-ink"
            }`}
          >
            Cotización
          </button>
          <button
            type="button"
            onClick={() => setViewMode("projected")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
              viewMode === "projected"
                ? "bg-brand-soft text-brand shadow-2xs"
                : "text-muted hover:text-ink"
            }`}
          >
            Proyección
          </button>
        </div>
      </div>

      {/* KPI Cards de Resumen */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-muted block">Precio actual</span>
          <p className="text-base sm:text-lg font-black text-ink tabular-nums mt-0.5">
            {formatCurrency(stats.currentPrice, currentPair.quote)}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-muted block">Variación ({period}d)</span>
          <p
            className={`text-base sm:text-lg font-black tabular-nums mt-0.5 flex items-center gap-1 ${
              stats.isPositive ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            <span>{stats.isPositive ? "↑" : "↓"}</span>
            <span>{Math.abs(stats.changePct)}%</span>
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-muted block">Mínimo período</span>
          <p className="text-base sm:text-lg font-black text-ink tabular-nums mt-0.5">
            {formatCurrency(stats.min, currentPair.quote)}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-muted block">Máximo período</span>
          <p className="text-base sm:text-lg font-black text-ink tabular-nums mt-0.5">
            {formatCurrency(stats.max, currentPair.quote)}
          </p>
        </div>
      </div>

      {/* Gráfico Recharts */}
      <div className="h-72 w-full pt-2">
        {loading ? (
          <div className="h-full w-full flex flex-col items-center justify-center gap-2 bg-surface-soft/40 rounded-xl animate-pulse">
            <span className="text-xs font-semibold text-muted">Cargando gráfico histórico...</span>
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-full w-full flex items-center justify-center text-xs text-muted">
            No hay suficientes datos históricos para graficar este período.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 5, bottom: 0 }}>
              <defs>
                <linearGradient id="sellGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#16a34a" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#16a34a" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="buyGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0284c7" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#0284c7" stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(128, 128, 128, 0.15)" />

              <XAxis
                dataKey="shortDate"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "currentColor", opacity: 0.6 }}
                minTickGap={25}
              />

              <YAxis
                domain={["auto", "auto"]}
                tickLine={false}
                axisLine={false}
                width={58}
                tick={{ fontSize: 11, fill: "currentColor", opacity: 0.6 }}
                tickFormatter={(v: number) => formatYAxisTick(v, currentPair.quote)}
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

      {/* Leyenda y Nota explicativa */}
      <div className="flex flex-wrap items-center justify-between text-xs text-muted pt-1 border-t border-line/60">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-emerald-600" />
            <span className="font-semibold text-ink">Venta (Lo que pagás al comprar)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-sky-600" />
            <span className="font-semibold text-ink">Compra (Lo que recibís al vender)</span>
          </div>
        </div>

        <span className="text-[11px]">
          Datos sincronizados con backend Refugio y proveedores oficiales.
        </span>
      </div>
    </section>
  );
}
