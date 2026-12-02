import { lazy, Suspense, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { QuotesPanel } from "../components/dashboard/QuotesPanel";
import {
  getWallet,
  createDeposit,
  DEPOSIT_LIMITS,
  type WalletBalance,
  type DepositCurrency,
} from "../services/wallet";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const RateHistoryComparator = lazy(() =>
  import("../components/dashboard/RateHistoryComparator").then((module) => ({
    default: module.RateHistoryComparator,
  })),
);

function RateHistoryComparatorSkeleton() {
  return (
    <section
      role="status"
      aria-label="Cargando comparador histórico"
      className="min-w-0 space-y-6 rounded-2xl border border-line bg-surface p-5 shadow-xs sm:p-6"
    >
      <span className="sr-only">Cargando comparador histórico…</span>
      <div aria-hidden="true" className="space-y-6 animate-pulse">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="space-y-2">
            <div className="h-6 w-64 max-w-full rounded bg-surface-soft" />
            <div className="h-3.5 w-80 max-w-full rounded bg-surface-soft" />
          </div>
          <div className="h-9 w-48 rounded-xl bg-surface-soft" />
        </div>

        <div className="h-14 w-full rounded-xl bg-surface-soft/80" />
        <div className="h-20 w-full rounded-xl bg-surface-soft/80" />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-18 rounded-xl border border-line bg-page/60 p-3 space-y-2"
            >
              <div className="h-3 w-20 rounded bg-surface-soft" />
              <div className="h-5 w-24 rounded bg-surface-soft" />
            </div>
          ))}
        </div>

        <div className="h-72 w-full rounded-xl bg-surface-soft/60" />
        <div className="h-4 w-64 max-w-full rounded bg-surface-soft" />
      </div>
    </section>
  );
}

type WalletState =
  | { status: "loading" }
  | { status: "success"; balances: WalletBalance[] }
  | { status: "error"; message: string };

// Agrupa los dígitos sin convertir el importe a Number.
function formatBalance(amount: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(amount);

  if (!match) return amount;

  const [, sign, integer, fraction] = match;
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return `${sign}${grouped}${fraction !== undefined ? `,${fraction}` : ""}`;
}

function WalletIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0 text-brand"
    >
      <path d="M20 8V5a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v11H6a3 3 0 0 1-3-3V6" />
      <path d="M20 12h-5v5h5" />
      <path d="M17 14.5h.01" />
    </svg>
  );
}

export default function DashboardPage() {
  useDocumentTitle(
    "Mi Billetera | Refugio",
    "Consultá tus saldos en ARS, USD, USDT y BTC, cotizaciones de referencia en vivo y el comparador histórico de rendimientos en Refugio.",
  );

  const { user, firebaseUser, logout } = useAuth();
  const navigate = useNavigate();

  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [walletState, setWalletState] = useState<WalletState>({
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);

  // Modal de Recarga Simulada
  const [showReloadModal, setShowReloadModal] = useState(false);
  const [reloadCurrency, setReloadCurrency] = useState<DepositCurrency>("ARS");
  const [reloadAmount, setReloadAmount] = useState("100000");
  const [reloading, setReloading] = useState(false);
  const [reloadNotice, setReloadNotice] = useState<string | null>(null);
  const [reloadError, setReloadError] = useState<string | null>(null);

  const userName = user?.displayName || user?.email || "Usuario";

  useEffect(() => {
    if (!firebaseUser) return;

    const controller = new AbortController();

    async function loadWallet() {
      setWalletState((previous) =>
        previous.status === "success" ? previous : { status: "loading" },
      );

      try {
        const data = await getWallet(controller.signal);

        if (!controller.signal.aborted) {
          setWalletState({
            status: "success",
            balances: data.wallet.balances,
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setWalletState({
            status: "error",
            message: "No pudimos cargar tus balances. Intentá nuevamente.",
          });
        }
      }
    }

    void loadWallet();

    return () => controller.abort();
  }, [firebaseUser, attempt]);

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError("");

    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      setLogoutError("No pudimos cerrar sesión. Intentá nuevamente.");
    } finally {
      setLoggingOut(false);
    }
  };

  const handleReloadSimulated = async (e: React.FormEvent) => {
    e.preventDefault();
    setReloadError(null);
    setReloadNotice(null);

    const amountNum = parseFloat(reloadAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setReloadError("Ingresá un monto válido mayor a 0.");
      return;
    }

    const limits = DEPOSIT_LIMITS[reloadCurrency];
    if (amountNum < 1) {
      setReloadError("El monto mínimo por recarga es 1.");
      return;
    }
    if (amountNum > limits.perDeposit) {
      setReloadError(
        `El monto máximo por recarga es ${limits.perDeposit.toLocaleString("es-AR")} ${reloadCurrency}.`
      );
      return;
    }

    setReloading(true);

    try {
      const result = await createDeposit({
        currency: reloadCurrency,
        amount: amountNum,
      });

      // Refrescar balances reales desde PostgreSQL
      setAttempt((current) => current + 1);

      const formattedAmount = Number(result.deposit.amount).toLocaleString("es-AR");
      setReloadNotice(
        `¡Recarga exitosa! Se acreditaron $${formattedAmount} ${reloadCurrency} en tu cuenta.`
      );
    } catch (err) {
      setReloadError(
        err instanceof Error
          ? err.message
          : "No pudimos completar la recarga en el servidor. Intentá nuevamente."
      );
    } finally {
      setReloading(false);
    }
  };

  return (
    <AppLayout
      userName={userName}
      onLogout={() => {
        void handleLogout();
      }}
      loggingOut={loggingOut}
      logoutError={logoutError}
    >
      <div className="relative isolate mx-auto min-w-0 max-w-5xl space-y-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-3xl"
        >
          <div className="absolute -right-16 top-0 size-64 rounded-full bg-taupe/15 blur-3xl" />
          <div className="absolute -left-20 top-72 size-64 rounded-full bg-brand/5 blur-3xl" />
        </div>

        {/* Encabezado con acción de recarga */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl text-ink">
              Tu billetera, simple y transparente.
            </h1>
            <p className="text-xs sm:text-sm text-muted mt-0.5">
              Gestión integral de tus activos y cotizaciones en tiempo real
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              className="!py-2 !px-4 text-xs sm:text-sm font-bold rounded-xl shadow-xs cursor-pointer"
              onClick={() => navigate("/transfer")}
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="shrink-0"
              >
                <path d="M22 2 11 13" />
                <path d="m22 2-7 20-4-9-9-4Z" />
              </svg>
              <span>Transferir</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              className="!py-2 !px-4 text-xs sm:text-sm font-bold rounded-xl shadow-xs cursor-pointer"
              onClick={() => {
                setShowReloadModal(true);
                setReloadNotice(null);
                setReloadError(null);
              }}
            >
              <span>+ Recargar saldo</span>
            </Button>
          </div>
        </header>

        {/* Banner Hero */}
        <section
          aria-labelledby="wallet-summary-title"
          className="relative overflow-hidden rounded-2xl bg-[#6E6259] px-5 py-6 text-white shadow-sm sm:px-6"
        >
          <svg
            viewBox="0 0 100 120"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute right-3 -bottom-5 h-36 w-32 text-[#CFC3B8]/40 sm:right-6"
          >
            <path
              d="M16 120V52a34 34 0 0 1 68 0v68"
              stroke="currentColor"
              strokeWidth="16"
            />
          </svg>

          <div className="relative max-w-[80%] space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-charcoal/30 text-[11px] font-bold backdrop-blur-xs">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse"
              />
              Cuenta activa
            </span>

            <h2
              id="wallet-summary-title"
              className="text-xl sm:text-2xl font-black tracking-tight pt-1"
            >
              Cuidá tu valor. Operá sin fricción.
            </h2>

            <p className="text-xs sm:text-sm leading-relaxed text-white/90 pt-0.5">
              Todas tus monedas en un solo lugar con cotizaciones en vivo y control total de tus fondos.
            </p>
          </div>
        </section>

        {/* Sección de Balances */}
        <section
          aria-labelledby="balances-title"
          aria-busy={walletState.status === "loading"}
        >
          <div className="mb-3">
            <h2 id="balances-title" className="text-lg sm:text-xl font-extrabold text-ink tracking-tight">
              Mis balances
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Saldos disponibles en tu cuenta para operar y transferir
            </p>
          </div>

          {walletState.status === "loading" && (
            <div
              role="status"
              aria-label="Cargando balances"
              className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4"
            >
              <span className="sr-only">Cargando tus balances…</span>
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  aria-hidden="true"
                  className="min-h-28 animate-pulse rounded-xl border border-line bg-surface p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-4 w-14 rounded bg-surface-soft" />
                    <div className="h-3 w-10 rounded bg-surface-soft" />
                  </div>
                  <div className="h-6 w-24 rounded bg-surface-soft" />
                  <div className="h-3 w-20 rounded bg-surface-soft" />
                </div>
              ))}
            </div>
          )}

          {walletState.status === "error" && (
            <div className="rounded-xl border border-line bg-surface p-4">
              <p role="alert" className="mb-3 text-sm text-danger font-medium">
                {walletState.message}
              </p>

              <Button
                variant="secondary"
                onClick={() => {
                  setAttempt((current) => current + 1);
                }}
              >
                Reintentar
              </Button>
            </div>
          )}

          {walletState.status === "success" &&
            (walletState.balances.length === 0 ? (
              <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">
                Tu billetera todavía no tiene balances disponibles.
              </p>
            ) : (
              <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4">
                {walletState.balances.map((balance) => (
                  <div
                    key={balance.currency_code}
                    role="group"
                    aria-label={balance.name}
                    className="min-h-28 min-w-0 rounded-xl border border-line bg-surface p-4 shadow-2xs hover:border-brand/40 transition-colors"
                  >
                    <div className="mb-2 flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <WalletIcon />
                        <h3 className="text-xs font-bold text-ink">
                          {balance.currency_code}
                        </h3>
                      </div>
                      <span className="text-[10px] uppercase font-bold text-muted">
                        {balance.type}
                      </span>
                    </div>

                    <p className="wrap-anywhere text-base sm:text-lg font-black tracking-tight text-ink tabular-nums">
                      <span className="sr-only">Saldo: </span>
                      {formatBalance(balance.amount)}
                    </p>

                    <p className="text-[11px] text-muted truncate mt-0.5">
                      {balance.name}
                    </p>
                  </div>
                ))}
              </div>
            ))}
        </section>

        {/* Panel de Cotizaciones de Referencia */}
        <QuotesPanel />

        {/* Comparador Histórico con Gráficos Recharts */}
        <Suspense fallback={<RateHistoryComparatorSkeleton />}>
          <RateHistoryComparator />
        </Suspense>

        {/* Modal para Recarga de Dinero */}
        {showReloadModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal/40 backdrop-blur-xs"
            onClick={(event) => {
              if (event.target === event.currentTarget && !reloading) {
                setShowReloadModal(false);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="reload-modal-title"
              className="w-full max-w-md bg-surface rounded-2xl border border-line p-6 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3
                    id="reload-modal-title"
                    className="text-lg font-bold text-ink"
                  >
                    Recargar saldo
                  </h3>
                  <p className="text-xs text-muted">
                    Acreditá fondos en tu cuenta para operar
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar diálogo"
                  disabled={reloading}
                  onClick={() => setShowReloadModal(false)}
                  className="rounded-lg text-muted hover:bg-surface-soft hover:text-ink text-sm font-bold p-1.5 cursor-pointer disabled:opacity-50"
                >
                  ✕
                </button>
              </div>

              {reloadNotice ? (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-success-surface border border-success/30 text-success text-sm font-medium leading-relaxed">
                    {reloadNotice}
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    className="w-full !py-2.5 font-bold"
                    onClick={() => {
                      setShowReloadModal(false);
                      setReloadNotice(null);
                    }}
                  >
                    Entendido
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleReloadSimulated} className="space-y-4">
                  {reloadError && (
                    <div className="p-3 rounded-xl bg-danger-surface border border-danger/30 text-danger text-xs font-semibold">
                      {reloadError}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reload-currency"
                      className="text-sm font-semibold text-ink"
                    >
                      Moneda a recargar
                    </label>
                    <select
                      id="reload-currency"
                      value={reloadCurrency}
                      onChange={(e) => {
                        const curr = e.target.value as DepositCurrency;
                        setReloadCurrency(curr);
                        if (curr === "ARS") setReloadAmount("100000");
                        if (curr === "USD") setReloadAmount("500");
                      }}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-semibold text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    >
                      <option value="ARS">ARS · Peso argentino (Hasta $1.000.000)</option>
                      <option value="USD">USD · Dólar estadounidense (Hasta $1.000)</option>
                    </select>
                    <p className="text-[11px] text-muted leading-relaxed">
                      Acreditación directa en ARS y USD para fondear tu cuenta en esta etapa. Para USDT o BTC podés convertir fondos desde Swap.
                    </p>
                  </div>

                  <Input
                    label="Monto a recargar"
                    type="number"
                    step="any"
                    min="1"
                    max={DEPOSIT_LIMITS[reloadCurrency].perDeposit}
                    value={reloadAmount}
                    onChange={(e) => setReloadAmount(e.target.value)}
                    required
                  />

                  {/* Atajos de montos sugeridos */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {reloadCurrency === "ARS" && (
                      <>
                        <button
                          type="button"
                          onClick={() => setReloadAmount("50000")}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-soft text-ink hover:bg-brand/10 hover:text-brand transition-colors cursor-pointer"
                        >
                          + $50.000
                        </button>
                        <button
                          type="button"
                          onClick={() => setReloadAmount("100000")}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-soft text-ink hover:bg-brand/10 hover:text-brand transition-colors cursor-pointer"
                        >
                          + $100.000
                        </button>
                        <button
                          type="button"
                          onClick={() => setReloadAmount("500000")}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-soft text-ink hover:bg-brand/10 hover:text-brand transition-colors cursor-pointer"
                        >
                          + $500.000
                        </button>
                        <button
                          type="button"
                          onClick={() => setReloadAmount("1000000")}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-soft text-ink hover:bg-brand/10 hover:text-brand transition-colors cursor-pointer"
                        >
                          Máx ($1.000.000)
                        </button>
                      </>
                    )}
                    {reloadCurrency === "USD" && (
                      <>
                        <button
                          type="button"
                          onClick={() => setReloadAmount("100")}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-soft text-ink hover:bg-brand/10 hover:text-brand transition-colors cursor-pointer"
                        >
                          + $100
                        </button>
                        <button
                          type="button"
                          onClick={() => setReloadAmount("500")}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-soft text-ink hover:bg-brand/10 hover:text-brand transition-colors cursor-pointer"
                        >
                          + $500
                        </button>
                        <button
                          type="button"
                          onClick={() => setReloadAmount("1000")}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-soft text-ink hover:bg-brand/10 hover:text-brand transition-colors cursor-pointer"
                        >
                          Máx ($1.000)
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex gap-2 justify-end pt-3">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setShowReloadModal(false)}
                      disabled={reloading}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      loading={reloading}
                      loadingText="Acreditando…"
                      className="font-bold"
                    >
                      Confirmar recarga
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
