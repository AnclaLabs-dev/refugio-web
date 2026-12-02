import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
import { useAuth } from "../context/AuthContext";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { ApiError } from "../services/api";
import {
  createGoal,
  getGoals,
  updateGoal,
  type GoalsResponse,
} from "../services/goals";
import {
  getWalletSummary,
  type WalletSummary,
} from "../services/summary";

const goalCurrencies = ["ARS", "USD", "USDT", "BTC"] as const;
const MAX_TARGET_CENTS = 10_000_000_000n;

interface GoalErrors {
  name?: string;
  target?: string;
}

function toCents(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);

  if (!match) {
    throw new Error("El importe no tiene un formato válido.");
  }

  const [, integer, fraction = ""] = match;

  return (
    BigInt(integer) * 100n +
    BigInt(fraction.padEnd(2, "0"))
  );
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

function getLoadError(
  error: unknown,
  resource: "goals" | "summary",
): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Tu sesión no está disponible. Volvé a iniciar sesión.";
    }

    if (error.status === 404) {
      return resource === "goals"
        ? "No pudimos consultar tus metas. Verificá que tu cuenta esté sincronizada."
        : "No pudimos encontrar tu billetera. Volvé al inicio y verificá tu cuenta.";
    }

    if (error.status === 503) {
      return resource === "summary"
        ? "No hay cotizaciones suficientes para valorar tus saldos. Intentá más tarde."
        : "El servicio de metas no está disponible. Intentá más tarde.";
    }
  }

  return resource === "goals"
    ? "No pudimos consultar tus metas. Intentá nuevamente."
    : "No pudimos actualizar la valuación de tus saldos. Intentá nuevamente.";
}

function getSaveError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Tu sesión no está disponible. Volvé a iniciar sesión y consultá tus metas antes de reintentar.";
    }

    if (error.status === 409) {
      return "La meta cambió o ya existe una meta activa. Actualizamos los datos para que puedas revisarlos.";
    }

    if (error.status === 404) {
      return "La meta ya no está disponible o tu cuenta no está sincronizada. Actualizá los datos antes de continuar.";
    }

    if (error.status === 400 || error.status === 422) {
      return error.message;
    }
  }

  return (
    "No pudimos confirmar si la meta se guardó. " +
    "Consultaremos el servidor antes de permitir otro intento."
  );
}

export default function GoalsPage() {
  useDocumentTitle(
    "Metas de ahorro | Refugio",
    "Creá y seguí tu objetivo de ahorro en dólares con el resumen valuado de tus balances en ARS, USD, USDT y BTC.",
  );

  const { user } = useAuth();

  return (
    <GoalsContent
      key={user?.uid ?? "without-session"}
      userId={user?.uid ?? null}
    />
  );
}

function GoalsContent({ userId }: { userId: string | null }) {
  const [data, setData] = useState<GoalsResponse | null>(null);
  const [goalsLoading, setGoalsLoading] = useState(true);
  const [goalsError, setGoalsError] = useState("");

  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");

  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(
    null,
  );

  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [errors, setErrors] = useState<GoalErrors>({});

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [checkingSave, setCheckingSave] = useState(false);

  const mounted = useRef(false);
  const savingRef = useRef(false);
  const goalsController = useRef<AbortController | null>(null);

  const goal = data?.active ?? null;

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      goalsController.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!userId || savingRef.current) return;

    const controller = new AbortController();
    goalsController.current = controller;

    async function loadGoals() {
      setGoalsLoading(true);
      setGoalsError("");

      try {
        const response = await getGoals(controller.signal);

        if (!controller.signal.aborted) {
          setData(response);
          setCheckingSave(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setGoalsError(getLoadError(error, "goals"));
        }
      } finally {
        if (!controller.signal.aborted) {
          setGoalsLoading(false);
        }
      }
    }

    void loadGoals();

    return () => controller.abort();
  }, [userId, attempt]);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    async function loadSummary() {
      setSummaryLoading(true);
      setSummaryError("");

      try {
        const response = await getWalletSummary(controller.signal);

        toCents(response.summary.total_usd);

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
          setSummaryError(getLoadError(error, "summary"));
        }
      } finally {
        if (!controller.signal.aborted) {
          setSummaryLoading(false);
        }
      }
    }

    void loadSummary();

    return () => controller.abort();
  }, [userId, attempt]);

  useEffect(() => {
    const refresh = () => {
      if (
        document.visibilityState === "visible" &&
        !savingRef.current
      ) {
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
      total: toCents(summary.total_usd),
    };
  }, [summary]);

  const progress = useMemo(() => {
    if (!goal?.progress) return null;

    try {
      const serverProgress = goal.progress;

      const percentageHundredths = toCents(
        serverProgress.percent,
      );

      return {
        current: toCents(serverProgress.current_usd),
        remaining: toCents(serverProgress.remaining_usd),
        reached: serverProgress.achieved,
        percentage: formatDecimal(serverProgress.percent),
        valuedAt: serverProgress.valued_at,
        stale: serverProgress.stale,
        barValue:
          Number(
            percentageHundredths > 10_000n
              ? 10_000n
              : percentageHundredths,
          ) / 100,
      };
    } catch {
      // No mostramos progreso si el servidor entrega un formato inválido.
      return null;
    }
  }, [goal]);

  const hasValuation = Boolean(
    savings && summary && !summaryError,
  );

  const hasProgress = Boolean(
    progress && !goalsError,
  );

  const showForm =
    data !== null &&
    !goalsError &&
    (!goal || editing);

  const formOutdated =
    editing && editingGoalId !== (goal?.id ?? null);

  const formLocked =
    saving ||
    goalsLoading ||
    checkingSave ||
    Boolean(goalsError) ||
    formOutdated;

  function refreshData() {
    if (savingRef.current) return;
    setAttempt((value) => value + 1);
  }

  function startEditing() {
    if (!goal || savingRef.current) return;

    setEditingGoalId(goal.id);
    setName(goal.name);
    setTarget(goal.target_usd.replace(".", ","));
    setErrors({});
    setSaveError("");
    setNotice("");
    setEditing(true);
  }

  function cancelEditing() {
    if (savingRef.current) return;

    setEditing(false);
    setEditingGoalId(null);
    setName("");
    setTarget("");
    setErrors({});
    setSaveError("");
  }

  async function handleSaveGoal(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (
      savingRef.current ||
      formLocked ||
      !data ||
      !userId
    ) {
      return;
    }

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
    } else {
      const cents = toCents(normalizedTarget);

      if (cents <= 0n) {
        nextErrors.target = "El objetivo debe ser mayor que cero.";
      } else if (cents > MAX_TARGET_CENTS) {
        nextErrors.target =
          "El objetivo no puede superar US$ 100.000.000,00.";
      }
    }

    setErrors(nextErrors);
    setSaveError("");
    setNotice("");

    if (Object.keys(nextErrors).length > 0) return;

    const currentGoalId = goal?.id ?? null;
    const params = {
      name: normalizedName,
      target_usd: centsToDecimal(toCents(normalizedTarget)),
    };

    savingRef.current = true;
    goalsController.current?.abort();
    setSaving(true);

    try {
      const response = currentGoalId
        ? await updateGoal(currentGoalId, params)
        : await createGoal(params);

      if (!mounted.current) return;

      setData((current) => ({
        active: response.goal,
        history: current?.history ?? [],
      }));

      setCheckingSave(false);
      setEditing(false);
      setEditingGoalId(null);
      setName("");
      setTarget("");
      setErrors({});
      setNotice(
        currentGoalId
          ? "Meta actualizada correctamente."
          : "Meta creada correctamente.",
      );
    } catch (error) {
      if (!mounted.current) return;

      setSaveError(getSaveError(error));

      const definiteRejection =
        error instanceof ApiError &&
        [400, 404, 409, 422].includes(error.status);

      if (!definiteRejection) {
        setCheckingSave(true);
      }
    } finally {
      savingRef.current = false;

      if (mounted.current) {
        setSaving(false);
        setAttempt((value) => value + 1);
      }
    }
  }

  return (
    <AppLayout>
      <div className="mx-auto min-w-0 max-w-5xl">
        <header className="mb-8">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Metas de ahorro
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Definí un objetivo en USD y seguí tu progreso con el
            equivalente en dólares de tus saldos ARS, USD, USDT y BTC.
          </p>
        </header>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">
            Tu ahorro de referencia
          </h2>

          <Button
            variant="secondary"
            loading={goalsLoading || summaryLoading}
            loadingText="Actualizando…"
            disabled={saving}
            onClick={refreshData}
          >
            Actualizar datos
          </Button>
        </div>

        {goalsLoading && (
          <p role="status" className="mb-4 text-sm text-muted">
            Consultando tus metas…
          </p>
        )}

        {summaryLoading && (
          <p role="status" className="mb-4 text-sm text-muted">
            Consultando saldos y cotizaciones…
          </p>
        )}

        {goalsError && (
          <div className="mb-5 rounded-2xl border border-line bg-danger-surface p-4">
            <p role="alert" className="text-sm text-danger">
              {goalsError}
            </p>

            <Button
              variant="secondary"
              className="mt-3"
              onClick={refreshData}
              disabled={saving || goalsLoading}
            >
              Reintentar consulta
            </Button>
          </div>
        )}

        {summaryError && (
          <div className="mb-5 rounded-2xl border border-line bg-danger-surface p-4">
            <p role="alert" className="text-sm text-danger">
              {summaryError} Tu meta guardada no se modifica.
            </p>

            <Button
              variant="secondary"
              className="mt-3"
              onClick={refreshData}
              disabled={saving || summaryLoading}
            >
              Reintentar valuación
            </Button>
          </div>
        )}

        {hasValuation && savings && summary && (
          <section
            aria-labelledby="goals-composition-title"
            className="mb-6"
          >
            <h3 id="goals-composition-title" className="sr-only">
              Composición de tus saldos valuados en USD
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {savings.items.map((item) => (
                <div
                  key={item.currency}
                  className="min-w-0 rounded-2xl border border-line bg-surface p-4"
                >
                  <p className="text-sm font-bold text-brand">
                    {item.currency}
                  </p>

                  <p className="mt-2 wrap-anywhere text-sm font-semibold tabular-nums">
                    {formatDecimal(item.amount)} {item.currency}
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
                  Total de saldos valuados en USD
                </p>

                <p className="mt-1 wrap-anywhere text-2xl font-extrabold tabular-nums">
                  {formatUsd(savings.total)}
                </p>
              </div>

              <div className="text-xs leading-relaxed text-muted">
                <p>
                  Valuación de saldos:{" "}
                  <time dateTime={summary.valued_at}>
                    {formatDate(summary.valued_at)}
                  </time>
                </p>

                <p className="mt-1">
                  Incluye pesos convertidos a su equivalente en USD.
                </p>
              </div>
            </div>

            {summary.stale && (
              <p
                role="status"
                className="mt-4 rounded-xl bg-warning-surface p-3 text-sm text-warning"
              >
                La composición de saldos utiliza cotizaciones
                desactualizadas. Sus valores pueden cambiar al
                actualizarse.
              </p>
            )}
          </section>
        )}

        {notice && (
          <p
            role="status"
            className="mb-5 rounded-xl bg-success-surface p-3 text-sm text-success"
          >
            {notice}
          </p>
        )}

        {saveError && (
          <p
            role="alert"
            className="mb-5 rounded-xl bg-danger-surface p-4 text-sm text-danger"
          >
            {saveError}
          </p>
        )}

        {checkingSave && (
          <p
            role="status"
            className="mb-5 rounded-xl bg-warning-surface p-3 text-sm text-warning"
          >
            Necesitamos consultar la meta del servidor antes de
            permitir otro guardado. Usá “Actualizar datos” si la
            consulta no se completa.
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <section
            aria-labelledby="active-goal-title"
            className="min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="active-goal-title" className="text-xl font-bold">
                Meta activa
              </h2>

              {goal && !editing && (
                <Button
                  variant="ghost"
                  onClick={startEditing}
                  disabled={
                    saving ||
                    goalsLoading ||
                    checkingSave ||
                    Boolean(goalsError)
                  }
                >
                  Editar meta
                </Button>
              )}
            </div>

            {!data ? (
              <p className="mt-4 text-sm leading-relaxed text-muted">
                {goalsError
                  ? "Reintentá la consulta para ver tu meta."
                  : "Cargando la información de tu meta…"}
              </p>
            ) : !goal ? (
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Todavía no tenés una meta activa. Creá un objetivo
                para comenzar a seguir tu progreso.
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
                    {formatUsd(toCents(goal.target_usd))}
                  </p>
                </div>

                {hasProgress && progress ? (
                  <>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="wrap-anywhere text-sm font-semibold">
                        {formatUsd(progress.current)}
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
                        style={{ width: `${progress.barValue}%` }}
                      />
                    </div>

                    <p className="text-sm leading-relaxed text-muted">
                      {progress.reached
                        ? "Tu ahorro de referencia alcanza o supera este objetivo."
                        : `Faltan ${formatUsd(progress.remaining)} para alcanzar el objetivo.`}
                    </p>

                    <p className="text-xs leading-relaxed text-muted">
                      Progreso valuado:{" "}
                      <time dateTime={progress.valuedAt}>
                        {formatDate(progress.valuedAt)}
                      </time>
                    </p>

                    {progress.stale && (
                      <p
                        role="status"
                        className="rounded-xl bg-warning-surface p-3 text-sm text-warning"
                      >
                        El progreso de la meta utiliza cotizaciones
                        desactualizadas. Actualizá los datos para
                        consultar una referencia más reciente.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted">
                    El progreso no está disponible. Actualizá los
                    datos para volver a consultarlo. Tu meta sigue
                    guardada.
                  </p>
                )}

                <p className="border-t border-line pt-4 text-xs leading-relaxed text-muted">
                  Crear una meta no aparta ni mueve fondos. El
                  progreso puede subir o bajar por cambios en tus
                  saldos y en las cotizaciones.
                </p>
              </div>
            )}
          </section>

          {showForm ? (
            <form
              id="goal-form"
              onSubmit={(event) => {
                void handleSaveGoal(event);
              }}
              noValidate
              aria-busy={saving}
              className="min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-6"
            >
              <h2 className="text-xl font-bold">
                {goal ? "Editar objetivo" : "Crear objetivo"}
              </h2>

              {formOutdated && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl bg-warning-surface p-3 text-sm text-warning"
                >
                  La meta activa cambió mientras editabas. Cancelá
                  esta edición y revisá los datos actuales.
                </p>
              )}

              <fieldset
                disabled={formLocked}
                className="mt-5 min-w-0 space-y-5"
              >
                <legend className="sr-only">
                  Datos de la meta de ahorro
                </legend>

                <div>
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

                <div>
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
                    maxLength={30}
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
                    Máximo: US$ 100.000.000,00.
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

                <Button
                  type="submit"
                  loading={saving}
                  loadingText="Guardando…"
                  disabled={formLocked}
                >
                  {goal ? "Guardar cambios" : "Crear meta"}
                </Button>
              </fieldset>

              {editing && (
                <Button
                  variant="ghost"
                  className="mt-3"
                  onClick={cancelEditing}
                  disabled={saving}
                >
                  Cancelar
                </Button>
              )}
            </form>
          ) : (
            <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
              <h2 className="text-xl font-bold">
                ¿Cómo se calcula el progreso?
              </h2>

              <p className="mt-4 text-sm leading-relaxed text-muted">
                El progreso se obtiene de la valuación total que
                informa el servidor. Incluye tus saldos ARS, USD,
                USDT y BTC expresados en dólares.
              </p>

              <p className="mt-4 text-sm leading-relaxed text-muted">
                Los pesos se convierten a su equivalente en USD con
                las cotizaciones utilizadas por el servicio. USDT y
                BTC también se valúan a precio de mercado.
              </p>

              <p className="mt-4 text-xs leading-relaxed text-muted">
                La composición de saldos y el progreso se consultan
                por separado. Sus horarios de valuación pueden
                diferir y producir pequeñas diferencias entre los
                importes mostrados.
              </p>

              <p className="mt-4 text-xs leading-relaxed text-muted">
                Los datos se consultan al abrir esta pantalla, al
                volver a la pestaña y cada minuto mientras permanece
                visible.
              </p>
            </section>
          )}
        </div>
      </div>
    </AppLayout>
  );
}