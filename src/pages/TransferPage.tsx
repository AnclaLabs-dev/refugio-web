import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { useAuth } from "../context/AuthContext";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { ApiError } from "../services/api";
import {
  createTransfer,
  lookupAlias,
  normalizeAlias,
  validateAliasFormat,
} from "../services/transfer";
import { getMe } from "../services/user";
import { getWallet, type WalletBalance } from "../services/wallet";
import {
  TRANSFER_CURRENCIES,
  TRANSFER_CURRENCY_META,
  type PublicProfile,
  type TransferCurrency,
  type TransferResult,
} from "../types/transfer";
import {
  formatDecimalEsAR,
  fromMinorUnits,
  toMinorUnits,
} from "../utils/amounts";
import {
  getPendingTransferKey,
  readPendingTransfer,
  removePendingItem,
  savePendingTransfer,
  type PendingTransferOperation,
} from "../utils/pendingOperations";

type Step = "recipient" | "amount" | "confirm" | "receipt";

type WalletState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; balances: WalletBalance[] };

const QUICK_PERCENTAGES = [
  { label: "25%", value: 25 },
  { label: "50%", value: 50 },
  { label: "75%", value: 75 },
  { label: "Máx", value: 100 },
] as const;

function formatAmountEsAR(raw: string, maxDecimals?: number): string {
  return formatDecimalEsAR(raw, { maxDecimals });
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "Fecha no disponible";
  }

  return date.toLocaleString("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getInitials(name: string | null, alias: string): string {
  const source = (name || alias).trim();
  const parts = source.split(/[\s.]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getLookupErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return "No existe ninguna cuenta de Refugio con ese alias. Verificá que esté bien escrito.";
    }
    if (error.status === 400) {
      return error.message || "El formato del alias no es válido.";
    }
    if (error.status === 401) {
      return "Tu sesión expiró. Volvé a iniciar sesión para continuar.";
    }
    return error.message;
  }

  return "No pudimos validar el alias en este momento. Intentá nuevamente.";
}

function getTransferErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Tu sesión expiró. Volvé a iniciar sesión para confirmar el estado de tu transferencia.";
    }
    if (error.status === 503) {
      return "El servicio de transferencias no está disponible temporalmente. Conservamos tu solicitud para reintentar con los mismos datos.";
    }
    return error.message;
  }

  return "No pudimos confirmar el resultado de la transferencia. Recuperá o reintentá la solicitud pendiente antes de iniciar otra.";
}

export default function TransferPage() {
  useDocumentTitle(
    "Transferir | Refugio",
    "Enviá fondos simulados por alias a otras cuentas de Refugio de forma rápida y con confirmación previa.",
  );

  const { user, firebaseUser } = useAuth();
  const userId = user?.uid ?? firebaseUser?.uid ?? null;

  return (
    <TransferContent
      key={userId ?? "without-session"}
      userId={userId}
    />
  );
}

function TransferContent({ userId }: { userId: string | null }) {
  const storageKey = getPendingTransferKey(userId);

  // Estado general de billetera y perfil propio
  const [walletState, setWalletState] = useState<WalletState>({
    status: "loading",
  });
  const [walletAttempt, setWalletAttempt] = useState(0);
  const [myAlias, setMyAlias] = useState<string | null>(null);
  const [copiedMyAlias, setCopiedMyAlias] = useState(false);

  // Flujo por pasos
  const [step, setStep] = useState<Step>("recipient");

  // Paso 1: Destinatario
  const [aliasInput, setAliasInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [recipient, setRecipient] = useState<PublicProfile | null>(null);

  // Paso 2: Moneda y monto
  const [currency, setCurrency] = useState<TransferCurrency>("ARS");
  const [amountInput, setAmountInput] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);

  // Paso 3: Confirmación e idempotencia persistente
  const [pendingTransfer, setPendingTransfer] =
    useState<PendingTransferOperation | null>(() =>
      readPendingTransfer(storageKey),
    );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Paso 4: Comprobante
  const [result, setResult] = useState<TransferResult | null>(null);
  const [copiedTxId, setCopiedTxId] = useState(false);

  const lookupAbortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      lookupAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    async function loadInitialData() {
      setWalletState((previous) =>
        previous.status === "success" ? previous : { status: "loading" },
      );

      try {
        const [walletData, meData] = await Promise.all([
          getWallet(controller.signal),
          getMe(controller.signal).catch(() => null),
        ]);

        if (!controller.signal.aborted) {
          setWalletState({
            status: "success",
            balances: walletData.wallet.balances,
          });
          if (meData?.alias) {
            setMyAlias(normalizeAlias(meData.alias));
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setWalletState({
            status: "error",
            message: "No pudimos cargar tus saldos. Intentá nuevamente.",
          });
        }
      }
    }

    void loadInitialData();

    return () => controller.abort();
  }, [userId, walletAttempt]);

  const balancesByCurrency = useMemo(() => {
    const map = new Map<TransferCurrency, WalletBalance>();
    if (walletState.status === "success") {
      for (const item of walletState.balances) {
        if (TRANSFER_CURRENCIES.includes(item.currency_code as TransferCurrency)) {
          map.set(item.currency_code as TransferCurrency, item);
        }
      }
    }
    return map;
  }, [walletState]);

  const currentMeta = TRANSFER_CURRENCY_META[currency];
  const currentBalanceRecord = balancesByCurrency.get(currency);
  const currentBalanceRaw = currentBalanceRecord?.amount ?? "0";
  const currentBalanceUnits =
    toMinorUnits(currentBalanceRaw, currentMeta.decimals) ?? 0n;

  const normalizedAmount = amountInput.trim().replace(",", ".");
  const amountUnits = toMinorUnits(normalizedAmount, currentMeta.decimals);

  const estimatedBalanceAfter =
    amountUnits !== null && amountUnits <= currentBalanceUnits
      ? fromMinorUnits(
          currentBalanceUnits - amountUnits,
          currentMeta.decimals,
          false,
        )
      : null;

  const handleCopyMyAlias = async () => {
    if (!myAlias) return;
    try {
      await navigator.clipboard.writeText(myAlias);
      setCopiedMyAlias(true);
      window.setTimeout(() => setCopiedMyAlias(false), 2000);
    } catch {
      // Sin acceso al portapapeles
    }
  };

  const handleLookupAlias = async (event: FormEvent) => {
    event.preventDefault();
    if (lookingUp) return;

    const normalized = normalizeAlias(aliasInput);
    setAliasInput(normalized);
    setLookupError(null);

    const formatError = validateAliasFormat(normalized);
    if (formatError) {
      setLookupError(formatError);
      return;
    }

    if (myAlias && normalized === myAlias) {
      setLookupError("No podés transferir a tu propia cuenta de Refugio.");
      return;
    }

    lookupAbortRef.current?.abort();
    const controller = new AbortController();
    lookupAbortRef.current = controller;

    setLookingUp(true);
    try {
      const profile = await lookupAlias(normalized, controller.signal);

      if (myAlias && normalizeAlias(profile.alias) === myAlias) {
        setLookupError("No podés transferir a tu propia cuenta de Refugio.");
        return;
      }

      setRecipient(profile);
      setSubmitError(null);
      setAmountError(null);
      setStep("amount");
    } catch (error) {
      if (controller.signal.aborted) return;
      setLookupError(getLookupErrorMessage(error));
    } finally {
      if (!controller.signal.aborted) {
        setLookingUp(false);
      }
    }
  };

  const handleSelectCurrency = (nextCurrency: TransferCurrency) => {
    if (nextCurrency === currency) return;
    setCurrency(nextCurrency);
    setAmountInput("");
    setAmountError(null);
    setSubmitError(null);
  };

  const handleAmountChange = (rawValue: string) => {
    const cleaned = rawValue.replace(",", ".");
    if (cleaned === "") {
      setAmountInput("");
      setAmountError(null);
      return;
    }

    if (!/^\d*\.?\d*$/.test(cleaned)) {
      return;
    }

    const [, fraction = ""] = cleaned.split(".");
    if (fraction.length > currentMeta.decimals) {
      return;
    }

    setAmountInput(cleaned);
    setAmountError(null);
  };

  const handleQuickPercentage = (pct: number) => {
    if (currentBalanceUnits <= 0n) return;
    const computed =
      pct === 100
        ? currentBalanceUnits
        : (currentBalanceUnits * BigInt(pct)) / 100n;

    if (computed <= 0n) {
      setAmountInput("");
      setAmountError("El saldo disponible es demasiado bajo para este porcentaje.");
      return;
    }

    setAmountInput(fromMinorUnits(computed, currentMeta.decimals, true));
    setAmountError(null);
  };

  const validateAmountStep = (): string | null => {
    if (!normalizedAmount) {
      return "Ingresá el monto que querés transferir.";
    }

    const parsedUnits = toMinorUnits(normalizedAmount, currentMeta.decimals);
    if (parsedUnits === null) {
      return `Ingresá un monto válido con hasta ${currentMeta.decimals} decimales.`;
    }

    if (parsedUnits <= 0n) {
      return "El monto debe ser mayor a 0.";
    }

    if (parsedUnits > currentBalanceUnits) {
      return `Saldo insuficiente. Tenés ${formatAmountEsAR(currentBalanceRaw, currentMeta.decimals)} ${currency} disponibles.`;
    }

    if (currentMeta.dailyLimit !== undefined) {
      const limitUnits = toMinorUnits(
        String(currentMeta.dailyLimit),
        currentMeta.decimals,
      );
      if (limitUnits !== null && parsedUnits > limitUnits) {
        return `El tope máximo por transferencia es ${currentMeta.dailyLimit.toLocaleString("es-AR")} ${currency}.`;
      }
    }

    return null;
  };

  const handleProceedToConfirm = (event: FormEvent) => {
    event.preventDefault();
    if (pendingTransfer) return;

    const error = validateAmountStep();
    if (error) {
      setAmountError(error);
      return;
    }

    setAmountError(null);
    setSubmitError(null);
    setStep("confirm");
  };

  const executeTransfer = async (operation: PendingTransferOperation) => {
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const response = await createTransfer({
        to_alias: operation.to_alias,
        currency: operation.currency,
        amount: operation.amount,
        idempotency_key: operation.idempotency_key,
      });

      removePendingItem(storageKey);

      if (!mountedRef.current) return;

      setPendingTransfer(null);
      setResult(response);
      setStep("receipt");
      setWalletAttempt((prev) => prev + 1);
    } catch (error) {
      if (!mountedRef.current) return;

      setSubmitError(getTransferErrorMessage(error));

      const rejected =
        error instanceof ApiError &&
        [400, 404, 409, 422].includes(error.status);

      if (rejected) {
        removePendingItem(storageKey);
        setPendingTransfer(null);
        setWalletAttempt((prev) => prev + 1);
      }
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleConfirmTransfer = async () => {
    if (submittingRef.current || submitting) return;

    if (!storageKey) {
      setSubmitError(
        "Tu sesión no está disponible. Volvé a iniciar sesión.",
      );
      return;
    }

    if (pendingTransfer) {
      await executeTransfer(pendingTransfer);
      return;
    }

    if (!recipient || amountUnits === null) return;

    const exactAmount = fromMinorUnits(amountUnits, currentMeta.decimals, true);
    const operation: PendingTransferOperation = {
      to_alias: normalizeAlias(recipient.alias),
      recipient_name: recipient.name,
      currency,
      amount: exactAmount,
      idempotency_key: window.crypto.randomUUID(),
    };

    if (!savePendingTransfer(storageKey, operation)) {
      setSubmitError(
        "No pudimos preparar la transferencia en este navegador. Habilitá el almacenamiento de la pestaña e intentá nuevamente.",
      );
      return;
    }

    setPendingTransfer(operation);
    await executeTransfer(operation);
  };

  const handleResetFlow = () => {
    if (pendingTransfer || submitting) return;
    setStep("recipient");
    setAliasInput("");
    setRecipient(null);
    setLookupError(null);
    setAmountInput("");
    setAmountError(null);
    setSubmitError(null);
    setResult(null);
    setCopiedTxId(false);
  };

  const handleCopyTxId = async () => {
    if (!result?.transfer.id) return;
    try {
      await navigator.clipboard.writeText(result.transfer.id);
      setCopiedTxId(true);
      window.setTimeout(() => setCopiedTxId(false), 2000);
    } catch {
      // Sin acceso al portapapeles
    }
  };

  const currentStepIndex =
    step === "recipient" ? 1 : step === "amount" ? 2 : step === "confirm" ? 3 : 4;

  return (
    <AppLayout>
      <div className="mx-auto min-w-0 max-w-5xl space-y-6">
        {/* Encabezado */}
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              Transferir
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
              Enviá pesos, dólares o cripto al instante y sin comisión a otra cuenta de Refugio usando su alias.
            </p>
          </div>

          {myAlias && (
            <button
              type="button"
              onClick={() => {
                void handleCopyMyAlias();
              }}
              className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-2xs transition-colors hover:border-brand/50 hover:bg-surface-soft cursor-pointer"
              title="Copiar tu alias de Refugio"
            >
              <span className="text-muted">Tu alias:</span>
              <span className="font-mono font-bold text-brand">{myAlias}</span>
              <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                {copiedMyAlias ? "Copiado" : "Copiar"}
              </span>
            </button>
          )}
        </header>

        {/* Operación pendiente de respuesta (recuperación idempotente) */}
        {pendingTransfer && (
          <section
            aria-labelledby="transfer-pending-title"
            className="rounded-2xl border border-line bg-warning-surface p-5 shadow-xs space-y-4 sm:p-6"
          >
            <h2
              id="transfer-pending-title"
              className="text-xl font-bold text-warning"
            >
              Transferencia pendiente de respuesta
            </h2>

            <p className="text-sm leading-relaxed text-ink">
              Solicitud: transferir{" "}
              <strong className="tabular-nums">
                {formatAmountEsAR(
                  pendingTransfer.amount,
                  TRANSFER_CURRENCY_META[pendingTransfer.currency].decimals,
                )}{" "}
                {pendingTransfer.currency}
              </strong>{" "}
              a{" "}
              <strong>
                {pendingTransfer.recipient_name || pendingTransfer.to_alias}
              </strong>{" "}
              (<span className="font-mono text-xs">{pendingTransfer.to_alias}</span>).
              Recuperá su resultado antes de iniciar otra transferencia.
            </p>

            {submitError && (
              <div
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger-surface p-3.5 text-sm font-semibold text-danger"
              >
                {submitError}
              </div>
            )}

            <Button
              type="button"
              variant="primary"
              loading={submitting}
              loadingText="Recuperando transferencia…"
              onClick={() => {
                void handleConfirmTransfer();
              }}
              className="cursor-pointer"
            >
              Recuperar resultado o reintentar
            </Button>
          </section>
        )}

        {/* Error de transferencia rechazada definitivamente fuera del paso confirm */}
        {!pendingTransfer && submitError && step !== "confirm" && (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger-surface p-3.5 text-sm font-semibold text-danger"
          >
            {submitError}
          </div>
        )}

        {/* Indicador de pasos */}
        {step !== "receipt" && !pendingTransfer && (
          <nav aria-label="Progreso de la transferencia">
            <ol className="grid grid-cols-3 gap-2">
              {[
                { index: 1, label: "Destinatario" },
                { index: 2, label: "Moneda y monto" },
                { index: 3, label: "Confirmación" },
              ].map((item) => {
                const isDone = currentStepIndex > item.index;
                const isCurrent = currentStepIndex === item.index;

                return (
                  <li
                    key={item.index}
                    className={[
                      "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors",
                      isCurrent
                        ? "border-brand bg-brand-soft/70 text-brand"
                        : isDone
                          ? "border-success/30 bg-success-surface/60 text-success"
                          : "border-line bg-surface/70 text-muted",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold",
                        isCurrent
                          ? "bg-brand text-on-brand"
                          : isDone
                            ? "bg-success text-white"
                            : "bg-surface-soft text-muted",
                      ].join(" ")}
                    >
                      {isDone ? "✓" : item.index}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        {/* Estado de error de carga de billetera */}
        {walletState.status === "error" && (
          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs space-y-3">
            <p role="alert" className="text-sm font-medium text-danger">
              {walletState.message}
            </p>
            <Button
              variant="secondary"
              onClick={() => setWalletAttempt((prev) => prev + 1)}
            >
              Reintentar
            </Button>
          </section>
        )}

        {/* Skeleton inicial */}
        {walletState.status === "loading" && step !== "receipt" && (
          <section
            aria-busy="true"
            className="rounded-2xl border border-line bg-surface p-6 shadow-xs space-y-4 animate-pulse"
          >
            <div className="h-5 w-44 rounded bg-surface-soft" />
            <div className="h-11 w-full rounded-xl bg-surface-soft" />
            <div className="h-11 w-40 rounded-xl bg-surface-soft" />
          </section>
        )}

        {/* PASO 1: DESTINATARIO */}
        {!pendingTransfer && walletState.status === "success" && step === "recipient" && (
          <section
            aria-labelledby="transfer-recipient-title"
            className="rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-xs space-y-5"
          >
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand">
                Solo entre cuentas de Refugio
              </div>
              <h2
                id="transfer-recipient-title"
                className="text-lg font-extrabold text-ink tracking-tight"
              >
                ¿A quién le querés transferir?
              </h2>
              <p className="text-xs sm:text-sm text-muted">
                Ingresá el alias de Refugio del destinatario. Validaremos que la cuenta exista antes de elegir el monto.
              </p>
            </div>

            <form onSubmit={(e) => void handleLookupAlias(e)} className="space-y-4" noValidate>
              <Input
                label="Alias de Refugio"
                placeholder="ej. nombre.apellido.refugio"
                value={aliasInput}
                onChange={(e) => {
                  setAliasInput(e.target.value);
                  if (lookupError) setLookupError(null);
                }}
                hint="Entre 3 y 30 caracteres: letras, números y puntos, sin espacios."
                error={lookupError ?? undefined}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
              />

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  loading={lookingUp}
                  loadingText="Validando alias…"
                  className="w-full sm:w-auto cursor-pointer"
                >
                  Validar alias y continuar
                </Button>
              </div>
            </form>
          </section>
        )}

        {/* PASO 2: MONEDA Y MONTO */}
        {!pendingTransfer && walletState.status === "success" && step === "amount" && recipient && (
          <section
            aria-labelledby="transfer-amount-title"
            className="rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-xs space-y-6"
          >
            {/* Tarjeta del destinatario validado */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/30 bg-success-surface/40 p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-on-brand"
                >
                  {getInitials(recipient.name, recipient.alias)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-extrabold text-ink">
                      {recipient.name || "Usuario de Refugio"}
                    </p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-bold text-success">
                      ✓ Cuenta Refugio
                    </span>
                  </div>
                  <p className="truncate font-mono text-xs text-muted">
                    {recipient.alias}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setStep("recipient");
                  setAmountError(null);
                  setSubmitError(null);
                }}
                className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand-soft transition-colors cursor-pointer"
              >
                Cambiar
              </button>
            </div>

            <form onSubmit={handleProceedToConfirm} className="space-y-5" noValidate>
              {/* Selector de moneda (Fiat y Cripto) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="transfer-amount-title"
                    className="text-base font-extrabold text-ink"
                  >
                    Elegí la moneda
                  </h2>
                  <span className="text-[11px] font-semibold text-muted">
                    Fiat y Cripto disponibles
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {TRANSFER_CURRENCIES.map((code) => {
                    const meta = TRANSFER_CURRENCY_META[code];
                    const balance = balancesByCurrency.get(code)?.amount ?? "0";
                    const isSelected = currency === code;

                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleSelectCurrency(code)}
                        aria-pressed={isSelected}
                        className={[
                          "flex flex-col items-start rounded-xl border p-3 text-left transition-all cursor-pointer",
                          isSelected
                            ? "border-brand bg-brand-soft/60 ring-2 ring-brand/20"
                            : "border-line bg-surface hover:border-brand/40 hover:bg-surface-soft/50",
                        ].join(" ")}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-sm font-black text-ink">
                            {code}
                          </span>
                          <span
                            className={[
                              "rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase",
                              meta.type === "crypto"
                                ? "bg-amber-500/15 text-amber-700"
                                : "bg-surface-soft text-muted",
                            ].join(" ")}
                          >
                            {meta.type === "crypto" ? "Cripto" : "Fiat"}
                          </span>
                        </div>

                        <span className="mt-2 w-full truncate text-xs font-extrabold tabular-nums text-ink">
                          {formatAmountEsAR(balance, meta.decimals)}
                        </span>
                        <span className="w-full truncate text-[11px] text-muted">
                          {meta.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Input de monto + atajos */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-muted">
                    Disponible:{" "}
                    <strong className="font-extrabold tabular-nums text-ink">
                      {formatAmountEsAR(currentBalanceRaw, currentMeta.decimals)}{" "}
                      {currency}
                    </strong>
                  </span>
                  {currentMeta.dailyLimit !== undefined && (
                    <span className="text-muted">
                      Tope diario: {currentMeta.dailyLimit.toLocaleString("es-AR")}{" "}
                      {currency}
                    </span>
                  )}
                </div>

                <Input
                  label={`Monto en ${currency}`}
                  inputMode="decimal"
                  placeholder={currentMeta.decimals > 2 ? "0.0000" : "0.00"}
                  value={amountInput}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  error={amountError ?? undefined}
                  hint={`Hasta ${currentMeta.decimals} decimales. Transferencia inmediata sin comisión.`}
                  rightElement={
                    <span className="text-xs font-extrabold text-muted">
                      {currency}
                    </span>
                  }
                  className="font-bold tabular-nums text-lg pr-14"
                  required
                />

                <div className="flex flex-wrap items-center gap-2">
                  {QUICK_PERCENTAGES.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={currentBalanceUnits <= 0n}
                      onClick={() => handleQuickPercentage(item.value)}
                      className="rounded-lg border border-line bg-surface-soft px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Acciones */}
              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-between">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setStep("recipient");
                    setAmountError(null);
                  }}
                  className="cursor-pointer"
                >
                  Volver
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={currentBalanceUnits <= 0n}
                  className="cursor-pointer"
                >
                  Revisar transferencia
                </Button>
              </div>
            </form>
          </section>
        )}

        {/* PASO 3: CONFIRMACIÓN */}
        {!pendingTransfer &&
          walletState.status === "success" &&
          step === "confirm" &&
          recipient &&
          amountUnits !== null && (
            <section
              aria-labelledby="transfer-confirm-title"
              className="rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-xs space-y-5"
            >
              <div className="space-y-1">
                <h2
                  id="transfer-confirm-title"
                  className="text-lg font-extrabold text-ink tracking-tight"
                >
                  Revisá y confirmá tu transferencia
                </h2>
                <p className="text-xs sm:text-sm text-muted">
                  Verificá los datos antes de enviar. Las transferencias entre cuentas de Refugio se acreditan al instante.
                </p>
              </div>

              {/* Monto destacado */}
              <div className="rounded-2xl border border-brand/20 bg-brand-soft/40 p-5 text-center space-y-1">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">
                  Vas a transferir
                </span>
                <p className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums text-ink">
                  {formatAmountEsAR(
                    fromMinorUnits(amountUnits, currentMeta.decimals, true),
                    currentMeta.decimals,
                  )}{" "}
                  <span className="text-xl sm:text-2xl text-brand">
                    {currency}
                  </span>
                </p>
                <p className="text-xs font-semibold text-muted">
                  {currentMeta.name} ({currentMeta.type === "crypto" ? "Cripto" : "Fiat"})
                </p>
              </div>

              {/* Detalle de la operación */}
              <dl className="divide-y divide-line rounded-xl border border-line bg-surface-soft/40 px-4 text-sm">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted font-medium">Destinatario</dt>
                  <dd className="text-right font-bold text-ink">
                    {recipient.name || "Usuario de Refugio"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted font-medium">Alias</dt>
                  <dd className="text-right font-mono text-xs sm:text-sm font-bold text-ink">
                    {recipient.alias}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted font-medium">Comisión</dt>
                  <dd className="text-right font-bold text-success">
                    Gratis ($0)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted font-medium">Saldo actual</dt>
                  <dd className="text-right font-semibold tabular-nums text-ink">
                    {formatAmountEsAR(currentBalanceRaw, currentMeta.decimals)}{" "}
                    {currency}
                  </dd>
                </div>
                {estimatedBalanceAfter !== null && (
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-muted font-medium">
                      Saldo restante estimado
                    </dt>
                    <dd className="text-right font-extrabold tabular-nums text-ink">
                      {formatAmountEsAR(
                        estimatedBalanceAfter,
                        currentMeta.decimals,
                      )}{" "}
                      {currency}
                    </dd>
                  </div>
                )}
              </dl>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl border border-danger/30 bg-danger-surface p-3.5 text-sm font-semibold text-danger"
                >
                  {submitError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-between">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => {
                    setStep("amount");
                    setSubmitError(null);
                  }}
                  className="cursor-pointer"
                >
                  Editar monto
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  loading={submitting}
                  loadingText="Enviando transferencia…"
                  onClick={() => {
                    void handleConfirmTransfer();
                  }}
                  className="cursor-pointer"
                >
                  Confirmar y transferir
                </Button>
              </div>
            </section>
          )}

        {/* PASO 4: COMPROBANTE */}
        {step === "receipt" && result && (
          <section
            aria-labelledby="transfer-receipt-title"
            className="rounded-2xl border border-line bg-surface p-5 shadow-xs space-y-6 sm:p-6"
          >
            <div className="flex flex-col items-center text-center space-y-2">
              <div
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-full bg-success-surface text-success border border-success/30"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="28"
                  height="28"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </div>

              <h2
                id="transfer-receipt-title"
                className="text-xl sm:text-2xl font-black tracking-tight text-ink"
              >
                ¡Transferencia enviada!
              </h2>

              <p className="text-xs sm:text-sm text-muted">
                Los fondos se acreditaron al instante en la cuenta de Refugio de{" "}
                <strong className="text-ink">
                  {result.transfer.counterparty.name ||
                    result.transfer.counterparty.alias}
                </strong>
                .
              </p>

              {result.replayed && (
                <span className="inline-flex items-center rounded-full bg-surface-soft px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                  Operación recuperada (sin cobro duplicado)
                </span>
              )}

              <p className="pt-2 text-3xl sm:text-4xl font-black tabular-nums tracking-tight text-ink">
                {formatAmountEsAR(
                  result.transfer.amount,
                  TRANSFER_CURRENCY_META[result.transfer.currency].decimals,
                )}{" "}
                <span className="text-xl sm:text-2xl text-brand">
                  {result.transfer.currency}
                </span>
              </p>
            </div>

            <dl className="divide-y divide-line rounded-xl border border-line bg-surface-soft/40 px-4 text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted font-medium">Destinatario</dt>
                <dd className="text-right font-bold text-ink">
                  {result.transfer.counterparty.name || "Usuario de Refugio"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted font-medium">Alias</dt>
                <dd className="text-right font-mono text-xs sm:text-sm font-bold text-ink">
                  {result.transfer.counterparty.alias}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted font-medium">Fecha y hora</dt>
                <dd className="text-right font-semibold text-ink">
                  {formatDateTime(result.transfer.created_at)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted font-medium">Tu nuevo saldo</dt>
                <dd className="text-right font-extrabold tabular-nums text-ink">
                  {formatAmountEsAR(
                    result.transfer.balance_after,
                    TRANSFER_CURRENCY_META[result.transfer.currency].decimals,
                  )}{" "}
                  {result.transfer.currency}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-muted font-medium">ID de operación</dt>
                <dd className="flex items-center gap-2">
                  <span className="font-mono text-xs text-ink break-all">
                    {result.transfer.id}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyTxId();
                    }}
                    className="shrink-0 rounded-md border border-line bg-surface px-2 py-1 text-[11px] font-bold text-brand hover:bg-brand-soft transition-colors cursor-pointer"
                  >
                    {copiedTxId ? "¡Copiado!" : "Copiar"}
                  </button>
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                type="button"
                variant="primary"
                onClick={handleResetFlow}
                className="cursor-pointer"
              >
                Hacer otra transferencia
              </Button>
              <Link
                to="/movements"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand bg-surface px-4 py-2 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
              >
                Ver movimientos
              </Link>
              <Link
                to="/dashboard"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-transparent px-4 py-2 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
              >
                Volver al inicio
              </Link>
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  );
}
