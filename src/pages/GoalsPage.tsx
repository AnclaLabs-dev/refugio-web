import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";

import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
import { useAuth } from "../context/AuthContext";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { ApiError } from "../services/api";
import {
  getWalletSummary,
  type WalletSummary,
} from "../services/summary";

const goalCurrencies = ["USD", "USDT", "BTC"] as const;

interface GoalDraft {
  name: string;
  targetUsd: string;
}

interface GoalErrors {
  name?: string;
  target?: string;
}

// El resumen entrega value_usd con dos decimales.
// Trabajamos en centavos para sumar sin perder precisión.
function toCents(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);

  if (!match) {
    throw new Error("El importe en USD no tiene un formato válido.");
  }

  const [, integer, fraction = ""] = match;

  return BigInt(integer) * 100n +
    BigInt(fraction.padEnd(2, "0"));
}

function centsToDecimal(value: bigint): string {
  const integer = value / 100n;
  const fraction = (value % 100n).toString().padStart(2, "0");

  return `${integer}.${fraction}`;
}

function formatDecimal(value: string): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);

  if (!match) return value;

  const [, integer, fraction = ""] = match;
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return `${grouped},${fraction.padEnd(2, "0")}`;
}

function formatUsd(value: bigint): string {
  return `US$ ${formatDecimal(centsToDecimal(value))}`;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Fecha no disponible";
  }

  return date.toLocaleString("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function getSummaryError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Tu sesión no está disponible. Volvé a iniciar sesión.";
    }

    if (error.status === 503) {
      return "No hay cotizaciones suficientes para valorar tus saldos. Intentá más tarde.";
    }

    if (error.status === 404) {
      return "No pudimos encontrar tu billetera. Volvé al inicio y verificá tu cuenta.";
    }
  }

  return "No pudimos actualizar el progreso. Intentá nuevamente.";
}

export default function GoalsPage() {
  useDocumentTitle("Metas de ahorro | Refugio");

  const { user } = useAuth();

  return (
    <GoalsContent
      key={user?.uid ?? "without-session"}
      userId={user?.uid ?? null}
    />
  );
}

function GoalsContent({ userId }: { userId: string | null }) {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const [goal, setGoal] = useState<GoalDraft | null>(null);
  const [editing, setEditing] = useState(true);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [errors, setErrors] = useState<GoalErrors>({});
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    async function loadSummary() {
      setLoading(true);
      setSummaryError("");

      try {
        const response = await getWalletSummary(controller.signal);

        // Comprobamos las tres monedas necesarias para la meta.
        for (const currency of goalCurrencies) {
          const item = response.summary.composition.find(
            (entry) => entry.currency === currency,
          );

          if (!item) {
            throw new Error(`Falta la valuación de ${currency}.`);
          }

          toCents(item.value_usd);
        }

        if (!controller.signal.aborted) {
          setSummary(response.summary);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setSummaryError(getSummaryError(error));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadSummary();

    return () => controller.abort();
  }, [userId, attempt]);

  // Actualiza al volver a la pantalla/pestaña y cada minuto
  // mientras esta página esté visible.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        setAttempt((value) => value + 1);
      }
    };

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    const intervalId = window.setInterval(refresh, 60_000);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(intervalId);
    };
  }, []);

  const savings = useMemo(() => {
    if (!summary) return null;

    const items = goalCurrencies.map((currency) => {
      const item = summary.composition.find(
        (entry) => entry.currency === currency,
      );

      if (!item) {
        throw new Error(`Falta la valuación de ${currency}.`);
      }

      return {
        currency,
        amount: item.amount,
        value: toCents(item.value_usd),
      };
    });

    return {
      items,
      total: items.reduce((total, item) => total + item.value, 0n),
    };
  }, [summary]);

  const progress = useMemo(() => {
    if (!goal || !savings) return null;

    const targetCents = toCents(goal.targetUsd);
    const reached = savings.total >= targetCents;

    // Centésimas de porcentaje: 10000 equivale a 100,00 %.
    const percentageHundredths =
      (savings.total * 10_000n) / targetCents;

    const barValue = Number(
      percentageHundredths > 10_000n
        ? 10_000n
        : percentageHundredths,
    ) / 100;

    return {
      target: targetCents,
      reached,
      remaining: reached ? 0n : targetCents - savings.total,
      percentage: formatDecimal(
        centsToDecimal(percentageHundredths),
      ),
      barValue,
    };
  }, [goal, savings]);

  function handleApplyGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: GoalErrors = {};
    const normalizedName = name.trim();
    const normalizedTarget = target.trim().replace(",", ".");

    if (!normalizedName) {
      nextErrors.name = "Ingresá un nombre para tu meta.";
    } else if (normalizedName.length > 100) {
      nextErrors.name = "Usá hasta 100 caracteres.";
    }

    if (!/^\d+(?:\.\d{1,2})?$/.test(normalizedTarget)) {
      nextErrors.target =
        "Ingresá un objetivo en USD, sin separadores de miles y con hasta dos decimales.";
    } else if (toCents(normalizedTarget) <= 0n) {
      nextErrors.target = "El objetivo debe ser mayor que cero.";
    }

    setErrors(nextErrors);
    setNotice("");

    if (Object.keys(nextErrors).length > 0) return;

    const isEditing = goal !== null;

    setGoal({
      name: normalizedName,
      targetUsd: centsToDecimal(toCents(normalizedTarget)),
    });

    setEditing(false);
    setNotice(
      isEditing
        ? "Meta de prueba actualizada en esta pantalla."
        : "Meta de prueba creada en esta pantalla.",
    );
  }

  function startEditing() {
    if (!goal) return;

    setName(goal.name);
    setTarget(goal.targetUsd.replace(".", ","));
    setErrors({});
    setNotice("");
    setEditing(true);
  }

  const hasValuation = Boolean(
    savings && summary && !summaryError,
  );

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl">
        <header className="mb-8">
          <p className="text-xs font-extrabold tracking-widest text-brand uppercase">
            Objetivos de práctica
          </p>

          <h1 className="mt-3">Metas de ahorro</h1>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Definí un objetivo en USD y revisá tu progreso con el
            equivalente en dólares de tus saldos USD, USDT y BTC.
          </p>
        </header>

        <div className="mb-6 rounded-2xl border border-line bg-warning-surface p-4 text-sm leading-relaxed text-warning">
          <strong>Vista de prueba:</strong> la meta todavía no se
          guarda en el servidor y se pierde al recargar la página.
          Crear una meta no aparta ni mueve fondos.
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">
            Tu ahorro de referencia
          </h2>

          <Button
            variant="secondary"
            loading={loading}
            loadingText="Actualizando…"
            onClick={() => {
              setAttempt((value) => value + 1);
            }}
          >
            Actualizar saldos
          </Button>
        </div>

        {loading && (
          <p role="status" className="mb-4 text-sm text-muted">
            Consultando saldos y cotizaciones…
          </p>
        )}

        {summaryError && (
          <div className="mb-6 rounded-2xl border border-line bg-danger-surface p-4">
            <p role="alert" className="text-sm text-danger">
              {summaryError}
            </p>

            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => {
                setAttempt((value) => value + 1);
              }}
            >
              Reintentar
            </Button>
          </div>
        )}

        {hasValuation && savings && summary && (
          <>
            <section
              aria-labelledby="goals-composition-title"
              className="mb-6"
            >
              <h3 id="goals-composition-title" className="sr-only">
                Composición del ahorro considerado para la meta
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {savings.items.map((item) => (
                  <div
                    key={item.currency}
                    className="min-w-0 rounded-2xl border border-line bg-surface p-4"
                  >
                    <p className="text-sm font-bold text-brand">
                      {item.currency}
                    </p>

                    <p className="mt-2 wrap-anywhere text-sm font-semibold tabular-nums">
                      {item.amount.replace(".", ",")}{" "}
                      {item.currency}
                    </p>

                    <p className="mt-2 text-xs text-muted">
                      Equivalente en USD
                    </p>

                    <p className="mt-1 wrap-anywhere text-lg font-extrabold tabular-nums">
                      {formatUsd(item.value)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-surface-soft p-4">
                <div>
                  <p className="text-xs text-muted">
                    Total considerado para la meta
                  </p>
                  <p className="mt-1 wrap-anywhere text-2xl font-extrabold tabular-nums">
                    {formatUsd(savings.total)}
                  </p>
                </div>

                <div className="text-xs leading-relaxed text-muted">
                  <p>
                    Valuación:{" "}
                    <time dateTime={summary.valued_at}>
                      {formatDate(summary.valued_at)}
                    </time>
                  </p>

                  <p className="mt-1">
                    El saldo ARS no se incluye.
                  </p>
                </div>
              </div>
            </section>

            {summary.stale && (
              <p
                role="status"
                className="mb-6 rounded-xl bg-warning-surface p-3 text-sm text-warning"
              >
                La API está utilizando cotizaciones de caché
                desactualizadas. El progreso es una referencia
                temporal y puede cambiar al actualizarse.
              </p>
            )}
          </>
        )}

        {notice && (
          <p
            role="status"
            className="mb-5 rounded-xl bg-success-surface p-3 text-sm text-success"
          >
            {notice}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <section
            aria-labelledby="active-goal-title"
            className="min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="active-goal-title" className="text-lg font-bold">
                Meta activa de prueba
              </h2>

              {goal && !editing && (
                <Button
                  variant="ghost"
                  onClick={startEditing}
                >
                  Editar meta
                </Button>
              )}
            </div>

            {!goal ? (
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Creá un objetivo en el formulario para visualizar
                cómo se compara con tu ahorro actual.
              </p>
            ) : (
              <div className="mt-5 space-y-5">
                <div>
                  <h3 className="wrap-break-word text-xl font-extrabold">
                    {goal.name}
                  </h3>

                  <p className="mt-2 text-sm text-muted">
                    Objetivo
                  </p>

                  <p className="mt-1 wrap-anywhere text-xl font-bold tabular-nums">
                    {formatUsd(toCents(goal.targetUsd))}
                  </p>
                </div>

                {hasValuation && savings && progress ? (
                  <>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="wrap-anywhere text-sm font-semibold">
                        {formatUsd(savings.total)}
                      </p>

                      <p className="wrap-anywhere text-sm font-bold text-brand tabular-nums">
                        {progress.percentage} %
                      </p>
                    </div>

                    <div
                      role="progressbar"
                      aria-label={`Progreso de ${goal.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress.barValue}
                      aria-valuetext={`${progress.percentage} por ciento del objetivo`}
                      className="h-3 overflow-hidden rounded-full bg-surface-soft"
                    >
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{
                          width: `${progress.barValue}%`,
                        }}
                      />
                    </div>

                    <p className="text-sm leading-relaxed text-muted">
                      {progress.reached
                        ? "Tu ahorro de referencia alcanza o supera este objetivo."
                        : `Faltan ${formatUsd(progress.remaining)} para alcanzar el objetivo.`}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted">
                    El progreso se mostrará cuando podamos consultar
                    la valuación de tus saldos.
                  </p>
                )}

                <p className="border-t border-line pt-4 text-xs leading-relaxed text-muted">
                  El progreso puede subir o bajar por cambios en
                  tus balances y en las cotizaciones. No representa
                  dinero reservado ni una rentabilidad garantizada.
                </p>
              </div>
            )}
          </section>

          {editing ? (
            <form
              id="goal-draft-form"
              onSubmit={handleApplyGoal}
              noValidate
              className="min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-6"
            >
              <h2 className="text-lg font-bold">
                {goal ? "Editar objetivo de prueba" : "Crear objetivo de prueba"}
              </h2>

              <div className="mt-5">
                <label
                  htmlFor="goal-name"
                  className="mb-2 block text-sm font-semibold"
                >
                  Nombre de la meta
                </label>

                <input
                  id="goal-name"
                  name="goalName"
                  type="text"
                  maxLength={100}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setErrors((current) => ({
                      ...current,
                      name: undefined,
                    }));
                  }}
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={
                    errors.name ? "goal-name-error" : undefined
                  }
                  placeholder="Por ejemplo: fondo de emergencia"
                  className={[
                    "min-h-11 w-full rounded-xl border bg-surface px-3 py-2",
                    errors.name ? "border-danger" : "border-line",
                  ].join(" ")}
                />

                {errors.name && (
                  <p
                    id="goal-name-error"
                    role="alert"
                    className="mt-2 text-sm text-danger"
                  >
                    {errors.name}
                  </p>
                )}
              </div>

              <div className="mt-5">
                <label
                  htmlFor="goal-target"
                  className="mb-2 block text-sm font-semibold"
                >
                  Objetivo en USD
                </label>

                <input
                  id="goal-target"
                  name="targetUsd"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={target}
                  onChange={(event) => {
                    setTarget(event.target.value);
                    setErrors((current) => ({
                      ...current,
                      target: undefined,
                    }));
                  }}
                  aria-invalid={errors.target ? true : undefined}
                  aria-describedby={[
                    "goal-target-hint",
                    errors.target ? "goal-target-error" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  placeholder="Por ejemplo: 1000"
                  className={[
                    "min-h-11 w-full rounded-xl border bg-surface px-3 py-2 tabular-nums",
                    errors.target ? "border-danger" : "border-line",
                  ].join(" ")}
                />

                <p
                  id="goal-target-hint"
                  className="mt-2 text-xs text-muted"
                >
                  Sin separadores de miles y con hasta dos decimales.
                </p>

                {errors.target && (
                  <p
                    id="goal-target-error"
                    role="alert"
                    className="mt-2 text-sm text-danger"
                  >
                    {errors.target}
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button type="submit">
                  Aplicar meta de prueba
                </Button>

                {goal && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setEditing(false);
                      setErrors({});
                    }}
                  >
                    Cancelar
                  </Button>
                )}
              </div>

              <p className="mt-4 text-xs leading-relaxed text-muted">
                Esta configuración vive únicamente en la pantalla
                actual. El guardado permanente está pendiente de
                integración con el backend.
              </p>
            </form>
          ) : (
            <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
              <h2 className="text-lg font-bold">
                ¿Cómo se calcula el progreso?
              </h2>

              <p className="mt-4 text-sm leading-relaxed text-muted">
                Sumamos el equivalente en USD de tus saldos USD,
                USDT y BTC, según la valuación de mercado informada
                por el backend. No asumimos que USDT vale exactamente
                un dólar y no incluimos ARS.
              </p>

              <p className="mt-4 text-xs leading-relaxed text-muted">
                La valuación se consulta al abrir esta pantalla,
                al volver a la pestaña y cada minuto mientras
                permanece visible.
              </p>
            </section>
          )}
        </div>
      </div>
    </AppLayout>
  );
}