import {
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { Link } from "react-router-dom";

import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import {
  getTransactions,
  type HistoryTransaction,
  type HistoryFilters,
  type EmailStatus,
} from "../services/history";

type FilterCategory = "all" | "in" | "out" | "swap" | "transfer";

interface TransactionModalProps {
  tx: HistoryTransaction | null;
  onClose: () => void;
}

function formatRelativeTime(dateStr: string): string {
  const timestamp = Date.parse(dateStr);

  if (!Number.isFinite(timestamp)) return dateStr;

  const diffMs = Date.now() - timestamp;
  const minutes = Math.floor(diffMs / 60_000);

  if (minutes < 1) return "Hace instantes";
  if (minutes < 60) return `Hace ${minutes} min`;

  const hours = Math.floor(minutes / 60);

  if (hours < 24) return `Hace ${hours} h`;

  const days = Math.floor(hours / 24);

  if (days === 1) return "Ayer";
  if (days < 30) return `Hace ${days} días`;

  const months = Math.floor(days / 30);

  if (months < 12) {
    return `Hace ${months} ${months === 1 ? "mes" : "meses"}`;
  }

  return new Date(timestamp).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatExactDateTime(dateStr: string): string {
  const date = new Date(dateStr);

  if (Number.isNaN(date.getTime())) return dateStr;

  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(date);
}

function formatAmount(
  amountStr?: string | null,
  currency?: string | null,
): string {
  if (!amountStr || !currency) return "";

  const num = Number(amountStr);

  if (!Number.isFinite(num)) {
    return `${amountStr} ${currency}`;
  }

  if (currency === "ARS") {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  }

  if (currency === "USD" || currency === "USDT") {
    return `${currency} ${new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num)}`;
  }

  return `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 8,
  }).format(num)} ${currency}`;
}

function inferRateSource(tx: HistoryTransaction): string {
  if (tx.rate_source) return tx.rate_source;
  if (!tx.rate) return "N/A";

  if (
    tx.from?.currency === "BTC" ||
    tx.to?.currency === "BTC" ||
    tx.from?.currency === "USDT" ||
    tx.to?.currency === "USDT"
  ) {
    return "CoinGecko";
  }

  return "DolarApi";
}

function inferEmailStatus(tx: HistoryTransaction): EmailStatus {
  if (tx.email_status) return tx.email_status;
  return "SENT";
}

function EmailStatusBadge({ status }: { status: EmailStatus }) {
  if (status === "SENT") {
    return (
      <span
        title="Email de confirmación enviado exitosamente"
        className="inline-flex items-center gap-1 rounded-md border border-emerald-200/50 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700"
      >
        <svg
          viewBox="0 0 16 16"
          width="11"
          height="11"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0z" />
        </svg>
        Email enviado
      </span>
    );
  }

  if (status === "PENDING") {
    return (
      <span
        title="El envío de email está en cola de procesamiento"
        className="inline-flex items-center gap-1 rounded-md border border-amber-200/50 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700"
      >
        <svg
          viewBox="0 0 16 16"
          width="11"
          height="11"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M8 3.5a.5.5 0 0 0-1 0V9a.5.5 0 0 0 .252.434l3.5 2a.5.5 0 0 0 .496-.868L8 8.71V3.5z" />
          <path d="M8 16A8 8 0 1 0 8 0a8 8 0 0 0 0 16zm7-8A7 7 0 1 1 1 8a7 7 0 0 1 14 0z" />
        </svg>
        Email pendiente
      </span>
    );
  }

  return (
    <span
      title="Error en la entrega del email de comprobante"
      className="inline-flex items-center gap-1 rounded-md border border-rose-200/50 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700"
    >
      <svg
        viewBox="0 0 16 16"
        width="11"
        height="11"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14zm0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16z" />
        <path d="M7.002 11a1 1 0 1 1 2 0 1 1 0 0 1-2 0zM7.1 4.995a.905.905 0 1 1 1.8 0l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 4.995z" />
      </svg>
      Email falló
    </span>
  );
}

function getTxMetadata(tx: HistoryTransaction): {
  title: string;
  badgeLabel: string;
  isPositive: boolean;
  mainAmount: string;
  subAmount?: string;
  icon: "in" | "out" | "swap";
} {
  if (tx.type === "DEPOSIT") {
    return {
      title: "Recarga de saldo",
      badgeLabel: "Depósito",
      isPositive: true,
      mainAmount: `+ ${formatAmount(tx.to?.amount, tx.to?.currency)}`,
      icon: "in",
    };
  }

  if (tx.type === "TRANSFER") {
    const isSent = tx.direction === "sent";
    const counterparty =
      tx.counterparty?.name ||
      tx.counterparty?.alias ||
      "usuario";

    return {
      title: isSent
        ? `Transferencia a ${counterparty}`
        : `Transferencia de ${counterparty}`,
      badgeLabel: isSent ? "Egreso" : "Ingreso",
      isPositive: !isSent,
      mainAmount: isSent
        ? `- ${formatAmount(tx.from?.amount, tx.from?.currency)}`
        : `+ ${formatAmount(tx.to?.amount, tx.to?.currency)}`,
      icon: isSent ? "out" : "in",
    };
  }

  if (tx.type === "BUY") {
    return {
      title: `Compra de ${tx.to?.currency}`,
      badgeLabel: "Compra",
      isPositive: true,
      mainAmount: `+ ${formatAmount(tx.to?.amount, tx.to?.currency)}`,
      subAmount: `- ${formatAmount(tx.from?.amount, tx.from?.currency)}`,
      icon: "swap",
    };
  }

  if (tx.type === "SELL") {
    return {
      title: `Venta de ${tx.from?.currency}`,
      badgeLabel: "Venta",
      isPositive: false,
      mainAmount: `- ${formatAmount(tx.from?.amount, tx.from?.currency)}`,
      subAmount: `+ ${formatAmount(tx.to?.amount, tx.to?.currency)}`,
      icon: "swap",
    };
  }

  return {
    title: `Conversión ${tx.from?.currency} → ${tx.to?.currency}`,
    badgeLabel: "Conversión",
    isPositive: true,
    mainAmount: `+ ${formatAmount(tx.to?.amount, tx.to?.currency)}`,
    subAmount: `- ${formatAmount(tx.from?.amount, tx.from?.currency)}`,
    icon: "swap",
  };
}

function TransactionModal({
  tx,
  onClose,
}: TransactionModalProps) {
  const [copied, setCopied] = useState(false);

  if (!tx) return null;

  const meta = getTxMetadata(tx);
  const emailStatus = inferEmailStatus(tx);
  const source = inferRateSource(tx);

  const handleCopyId = () => {
    navigator.clipboard.writeText(tx.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="animate-fadeIn fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 text-ink shadow-xl sm:p-7"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex size-11 items-center justify-center rounded-xl text-lg font-bold shadow-2xs ${
                meta.icon === "in"
                  ? "bg-emerald-50 text-emerald-700"
                  : meta.icon === "out"
                    ? "bg-rose-50 text-rose-600"
                    : "bg-brand-soft text-brand"
              }`}
            >
              {meta.icon === "in"
                ? "↓"
                : meta.icon === "out"
                  ? "↑"
                  : "⇄"}
            </div>

            <div>
              <h3
                id="modal-title"
                className="text-base leading-tight font-extrabold text-ink"
              >
                {meta.title}
              </h3>

              <p className="mt-0.5 text-xs text-muted">
                {formatExactDateTime(tx.created_at)} (
                {formatRelativeTime(tx.created_at)})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-soft hover:text-ink"
            aria-label="Cerrar detalle"
          >
            ✕
          </button>
        </div>

        <div className="mb-5 rounded-xl bg-surface-soft p-4 text-center">
          <span className="text-xs font-semibold tracking-wider text-muted uppercase">
            Monto de la operación
          </span>

          <p
            className={`mt-1 text-2xl font-black tabular-nums ${
              meta.isPositive ? "text-emerald-700" : "text-ink"
            }`}
          >
            {meta.mainAmount}
          </p>

          {meta.subAmount && (
            <p className="mt-1 text-xs font-semibold text-muted">
              Entregado: {meta.subAmount}
            </p>
          )}
        </div>

        <div className="space-y-3 divide-y divide-line/60 text-xs">
          <div className="flex items-center justify-between pt-2">
            <span className="font-medium text-muted">
              Estado del email:
            </span>
            <EmailStatusBadge status={emailStatus} />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="font-medium text-muted">
              Tipo de operación:
            </span>
            <span className="font-bold text-ink uppercase">
              {tx.type}
            </span>
          </div>

          {tx.rate && (
            <div className="flex items-center justify-between pt-2">
              <span className="font-medium text-muted">
                Tasa de cambio aplicada:
              </span>
              <span className="font-bold text-ink tabular-nums">
                {tx.rate}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="font-medium text-muted">
              Fuente de cotización:
            </span>
            <span className="rounded border border-line bg-surface-soft px-2 py-0.5 font-semibold text-ink">
              {source}
            </span>
          </div>

          {tx.rate_fetched_at && (
            <div className="flex items-center justify-between pt-2">
              <span className="font-medium text-muted">
                Antigüedad de la tasa:
              </span>
              <span className="font-medium text-ink">
                {formatRelativeTime(tx.rate_fetched_at)}
              </span>
            </div>
          )}

          {tx.from && (
            <div className="flex items-center justify-between pt-2">
              <span className="font-medium text-muted">
                Saldo posterior ({tx.from.currency}):
              </span>
              <span className="font-bold text-ink tabular-nums">
                {formatAmount(
                  tx.from.balance_after,
                  tx.from.currency,
                )}
              </span>
            </div>
          )}

          {tx.to && (
            <div className="flex items-center justify-between pt-2">
              <span className="font-medium text-muted">
                Saldo posterior ({tx.to.currency}):
              </span>
              <span className="font-bold text-ink tabular-nums">
                {formatAmount(
                  tx.to.balance_after,
                  tx.to.currency,
                )}
              </span>
            </div>
          )}

          {tx.counterparty && (
            <div className="flex items-center justify-between pt-2">
              <span className="font-medium text-muted">
                Contraparte:
              </span>
              <span className="font-bold text-ink">
                {tx.counterparty.name || ""} (
                {tx.counterparty.alias})
              </span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="font-medium text-muted">
              ID de transacción:
            </span>

            <div className="flex items-center gap-1.5">
              <code className="max-w-40 truncate font-mono text-[11px] text-muted sm:max-w-50">
                {tx.id}
              </code>

              <button
                type="button"
                onClick={handleCopyId}
                className="text-[11px] font-semibold text-brand hover:underline"
              >
                {copied ? "¡Copiado!" : "Copiar"}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            className="px-4! py-2! text-xs"
          >
            Cerrar
          </Button>
        </div>
      </div>
    </div>
  );
}

const DEMO_TRANSACTIONS: HistoryTransaction[] = [
  {
    id: "tx-demo-1",
    type: "DEPOSIT",
    direction: null,
    from: null,
    to: {
      currency: "ARS",
      amount: "150000.00",
      balance_after: "150000.00",
    },
    rate: null,
    rate_source: "DolarApi",
    email_status: "SENT",
    counterparty: null,
    created_at: new Date(
      Date.now() - 1000 * 60 * 15,
    ).toISOString(),
  },
  {
    id: "tx-demo-2",
    type: "BUY",
    direction: null,
    from: {
      currency: "ARS",
      amount: "59000.00",
      balance_after: "91000.00",
    },
    to: {
      currency: "USD",
      amount: "50.00",
      balance_after: "50.00",
    },
    rate: "1180.00",
    rate_source: "DolarApi",
    rate_fetched_at: new Date(
      Date.now() - 1000 * 60 * 20,
    ).toISOString(),
    email_status: "SENT",
    counterparty: null,
    created_at: new Date(
      Date.now() - 1000 * 60 * 120,
    ).toISOString(),
  },
  {
    id: "tx-demo-3",
    type: "EXCHANGE",
    direction: null,
    from: {
      currency: "USD",
      amount: "25.00",
      balance_after: "25.00",
    },
    to: {
      currency: "BTC",
      amount: "0.00026",
      balance_after: "0.00026",
    },
    rate: "96150.00",
    rate_source: "CoinGecko",
    rate_fetched_at: new Date(
      Date.now() - 1000 * 60 * 60 * 5,
    ).toISOString(),
    email_status: "PENDING",
    counterparty: null,
    created_at: new Date(
      Date.now() - 1000 * 60 * 60 * 5,
    ).toISOString(),
  },
  {
    id: "tx-demo-4",
    type: "TRANSFER",
    direction: "sent",
    from: {
      currency: "ARS",
      amount: "10000.00",
      balance_after: "81000.00",
    },
    to: null,
    rate: null,
    email_status: "SENT",
    counterparty: {
      name: "Martín Gómez",
      alias: "martin.refugio",
    },
    created_at: new Date(
      Date.now() - 1000 * 60 * 60 * 26,
    ).toISOString(),
  },
  {
    id: "tx-demo-5",
    type: "TRANSFER",
    direction: "received",
    from: null,
    to: {
      currency: "USDT",
      amount: "15.00",
      balance_after: "15.00",
    },
    rate: null,
    email_status: "SENT",
    counterparty: {
      name: "Sofía Romero",
      alias: "sofia.crypto",
    },
    created_at: new Date(
      Date.now() - 1000 * 60 * 60 * 72,
    ).toISOString(),
  },
];

export default function MovementsPage() {
  useDocumentTitle(
    "Historial de Movimientos | Refugio",
    "Revisá el historial completo de tus compras, ventas, intercambios, depósitos y transferencias en Refugio.",
  );

  const [transactions, setTransactions] = useState<
    HistoryTransaction[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] =
    useState<FilterCategory>("all");
  const [currencyFilter, setCurrencyFilter] = useState("ALL");
  const [selectedTx, setSelectedTx] =
    useState<HistoryTransaction | null>(null);
  const [usingDemoData, setUsingDemoData] = useState(false);

  const buildFilters = useCallback(
    (cursor?: string): HistoryFilters => {
      const filters: HistoryFilters = {
        limit: 20,
        cursor,
      };

      if (activeCategory === "in") {
        filters.flow = "in";
      } else if (activeCategory === "out") {
        filters.flow = "out";
      } else if (activeCategory === "swap") {
        filters.types = ["BUY", "SELL", "EXCHANGE"];
      } else if (activeCategory === "transfer") {
        filters.types = ["TRANSFER"];
      }

      if (currencyFilter !== "ALL") {
        filters.currency = currencyFilter as
          | "ARS"
          | "USD"
          | "USDT"
          | "BTC";
      }

      return filters;
    },
    [activeCategory, currencyFilter],
  );

  useEffect(() => {
    let ignore = false;
    const filters = buildFilters();

    getTransactions(filters)
      .then((data) => {
        if (!ignore) {
          if (data.transactions.length > 0) {
            setTransactions(data.transactions);
            setNextCursor(data.next_cursor);
            setUsingDemoData(false);
          } else {
            setTransactions(DEMO_TRANSACTIONS);
            setNextCursor(null);
            setUsingDemoData(true);
          }

          setLoading(false);
        }
      })
      .catch(() => {
        if (!ignore) {
          setTransactions(DEMO_TRANSACTIONS);
          setUsingDemoData(true);
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [buildFilters]);

  const handleRefresh = () => {
    setRefreshing(true);
    setError(null);

    getTransactions(buildFilters())
      .then((data) => {
        if (data.transactions.length > 0) {
          setTransactions(data.transactions);
          setNextCursor(data.next_cursor);
          setUsingDemoData(false);
        } else {
          setTransactions(DEMO_TRANSACTIONS);
          setNextCursor(null);
          setUsingDemoData(true);
        }
      })
      .catch(() => {
        setTransactions(DEMO_TRANSACTIONS);
        setUsingDemoData(true);
      })
      .finally(() => {
        setRefreshing(false);
      });
  };

  const handleLoadMore = () => {
    if (!nextCursor || loadingMore) return;

    setLoadingMore(true);

    getTransactions(buildFilters(nextCursor))
      .then((data) => {
        setTransactions((previous) => [
          ...previous,
          ...data.transactions,
        ]);
        setNextCursor(data.next_cursor);
      })
      .catch(() => {
        setError("No pudimos cargar más transacciones.");
      })
      .finally(() => {
        setLoadingMore(false);
      });
  };

  const filteredTransactions = useMemo(() => {
    if (!usingDemoData) return transactions;

    return transactions.filter((tx) => {
      if (
        activeCategory === "in" &&
        tx.type !== "DEPOSIT" &&
        tx.direction !== "received"
      ) {
        return false;
      }

      if (
        activeCategory === "out" &&
        tx.direction !== "sent"
      ) {
        return false;
      }

      if (
        activeCategory === "swap" &&
        !["BUY", "SELL", "EXCHANGE"].includes(tx.type)
      ) {
        return false;
      }

      if (
        activeCategory === "transfer" &&
        tx.type !== "TRANSFER"
      ) {
        return false;
      }

      if (currencyFilter !== "ALL") {
        const hasCurrency =
          tx.from?.currency === currencyFilter ||
          tx.to?.currency === currencyFilter;

        if (!hasCurrency) return false;
      }

      return true;
    });
  }, [
    transactions,
    activeCategory,
    currencyFilter,
    usingDemoData,
  ]);

  return (
    <AppLayout>
      <div className="mx-auto min-w-0 max-w-5xl space-y-6">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              Historial de Movimientos
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
              Registro detallado con tipo, montos, tasa de cambio,
              fuente, antigüedad y comprobantes por email.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            onClick={handleRefresh}
            disabled={loading || refreshing}
            className="flex shrink-0 items-center gap-1.5 self-start rounded-xl px-3.5! py-2! text-xs font-semibold"
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={refreshing ? "animate-spin" : ""}
            >
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 21h5v-5" />
            </svg>

            <span>
              {refreshing ? "Actualizando..." : "Refrescar"}
            </span>
          </Button>
        </header>

        {error && (
          <div className="flex items-center justify-between rounded-xl border border-line bg-surface-soft/60 px-4 py-2.5 text-xs text-muted">
            <span>{error}</span>

            <button
              type="button"
              onClick={() => setError(null)}
              className="font-bold text-muted hover:text-ink"
              aria-label="Cerrar mensaje"
            >
              ✕
            </button>
          </div>
        )}

        {usingDemoData && (
          <div className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-soft/80 px-4 py-2.5 text-xs text-muted shadow-2xs sm:items-center">
            <svg
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="currentColor"
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-brand sm:mt-0"
            >
              <path d="M8 1a7 7 0 1 0 7 7A7.008 7.008 0 0 0 8 1Zm0 12.5A5.5 5.5 0 1 1 13.5 8 5.506 5.506 0 0 1 8 13.5ZM8 4.25a.875.875 0 1 0 .875.875A.875.875 0 0 0 8 4.25ZM7.25 7h1.5v4.5h-1.5Z" />
            </svg>

            <span>
              <strong className="font-semibold text-ink">
                Movimientos de ejemplo:
              </strong>{" "}
              Mostramos registros de muestra para ilustrar el formato
              visual del historial.
            </span>
          </div>
        )}

        <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-line/40 bg-surface-soft p-1">
            {[
              { id: "all", label: "Todos" },
              { id: "in", label: "Ingresos" },
              { id: "out", label: "Egresos" },
              { id: "swap", label: "Conversiones" },
              { id: "transfer", label: "Transferencias" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeCategory === tab.id}
                onClick={() => {
                  setActiveCategory(tab.id as FilterCategory);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all ${
                  activeCategory === tab.id
                    ? "bg-surface text-ink shadow-2xs"
                    : "text-muted hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="movements-currency"
              className="text-xs font-semibold text-muted"
            >
              Moneda:
            </label>

            <select
              id="movements-currency"
              name="currency"
              value={currencyFilter}
              onChange={(event) => {
                setCurrencyFilter(event.target.value);
              }}
              className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink shadow-2xs focus:border-brand focus:outline-hidden"
            >
              <option value="ALL">Todas las monedas</option>
              <option value="ARS">ARS ($)</option>
              <option value="USD">USD (Dólar)</option>
              <option value="USDT">USDT (Tether)</option>
              <option value="BTC">BTC (Bitcoin)</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
          {loading && transactions.length === 0 ? (
            <div className="space-y-4 p-8">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="flex animate-pulse items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="size-10 rounded-xl bg-surface-soft" />

                    <div className="space-y-1.5">
                      <div className="h-4 w-36 rounded bg-surface-soft" />
                      <div className="h-3 w-24 rounded bg-surface-soft" />
                    </div>
                  </div>

                  <div className="space-y-1.5 text-right">
                    <div className="ml-auto h-4 w-28 rounded bg-surface-soft" />
                    <div className="ml-auto h-3 w-16 rounded bg-surface-soft" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="p-12 text-center">
              <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-soft text-muted">
                <svg
                  viewBox="0 0 24 24"
                  width="24"
                  height="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" />
                  <path d="M16 13H8" />
                  <path d="M16 17H8" />
                  <path d="M10 9H8" />
                </svg>
              </div>

              <h3 className="text-sm font-bold text-ink">
                No hay movimientos registrados
              </h3>

              <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
                No encontramos operaciones que coincidan con los
                filtros aplicados.
              </p>

              <div className="mt-4 flex items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="px-3! py-1.5! text-xs"
                  onClick={() => {
                    setActiveCategory("all");
                    setCurrencyFilter("ALL");
                  }}
                >
                  Limpiar filtros
                </Button>

                <Link
                  to="/trade"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-3 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover"
                >
                  Operar ahora
                </Link>
              </div>
            </div>
          ) : (
            filteredTransactions.map((tx) => {
              const meta = getTxMetadata(tx);
              const emailStatus = inferEmailStatus(tx);
              const source = inferRateSource(tx);

              return (
                <div
                  key={tx.id}
                  onClick={() => setSelectedTx(tx)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" ||
                      event.key === " "
                    ) {
                      event.preventDefault();
                      setSelectedTx(tx);
                    }
                  }}
                  className="group flex cursor-pointer flex-col justify-between gap-3 p-4 transition-colors hover:bg-surface-soft/40 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div
                      className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-base font-bold shadow-2xs transition-transform group-hover:scale-105 ${
                        meta.icon === "in"
                          ? "bg-emerald-50 text-emerald-700"
                          : meta.icon === "out"
                            ? "bg-rose-50 text-rose-600"
                            : "bg-brand-soft text-brand"
                      }`}
                    >
                      {meta.icon === "in"
                        ? "↓"
                        : meta.icon === "out"
                          ? "↑"
                          : "⇄"}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="truncate text-sm font-bold text-ink transition-colors group-hover:text-brand">
                          {meta.title}
                        </h4>

                        <span className="rounded bg-surface-soft px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                          {meta.badgeLabel}
                        </span>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                        <span className="group/time relative inline-flex items-center">
                          <span className="cursor-help underline decoration-muted/40 decoration-dotted underline-offset-2 transition-colors hover:text-ink">
                            {formatRelativeTime(tx.created_at)}
                          </span>

                          <span className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 hidden flex-col items-center group-hover/time:flex">
                            <span className="rounded-lg bg-charcoal px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white shadow-xl backdrop-blur-xs">
                              {formatExactDateTime(tx.created_at)}
                            </span>

                            <span className="-mt-0.5 size-1.5 rotate-45 bg-charcoal" />
                          </span>
                        </span>

                        {tx.rate && (
                          <>
                            <span>•</span>
                            <span className="tabular-nums">
                              Tasa: {tx.rate}
                            </span>
                          </>
                        )}

                        <span>•</span>
                        <span className="text-muted/80">
                          {source}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end sm:text-right">
                    <EmailStatusBadge status={emailStatus} />

                    <div>
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          meta.isPositive
                            ? "text-emerald-700"
                            : "text-ink"
                        }`}
                      >
                        {meta.mainAmount}
                      </p>

                      {meta.subAmount && (
                        <p className="text-[11px] font-medium text-muted tabular-nums">
                          {meta.subAmount}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {nextCursor && (
          <div className="flex justify-center pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="rounded-xl px-5! py-2! text-xs font-bold"
            >
              {loadingMore
                ? "Cargando más..."
                : "Cargar más movimientos"}
            </Button>
          </div>
        )}

        <TransactionModal
          tx={selectedTx}
          onClose={() => setSelectedTx(null)}
        />
      </div>
    </AppLayout>
  );
}