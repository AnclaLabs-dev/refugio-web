import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";

import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
import { useAuth } from "../context/AuthContext";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { ApiError } from "../services/api";
import {
  createExchange,
  getExchangeQuote,
  type CreateExchangeParams,
  type ExchangeQuote,
  type ExchangeResult,
  type TradeCurrency,
} from "../services/exchange";
import {
  getWallet,
  type WalletBalance,
} from "../services/wallet";

const swapPairs = [
  { from: "ARS", to: "USD", label: "ARS → USD" },
  { from: "USD", to: "ARS", label: "USD → ARS" },
  { from: "USDT", to: "BTC", label: "USDT → BTC" },
  { from: "BTC", to: "USDT", label: "BTC → USDT" },
] as const;

const currencies: string[] = ["ARS", "USD", "USDT", "BTC"];

function formatAmount(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);

  if (!match) return value;

  const [, sign, integer, fraction] = match;
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return `${sign}${grouped}${
    fraction !== undefined ? `,${fraction}` : ""
  }`;
}

function formatSpread(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);

  if (!match) return "No disponible";

  const [, sign, integer, fraction = ""] = match;
  const padded = fraction.padEnd(2, "0");

  const percentInteger = `${integer}${padded.slice(0, 2)}`
    .replace(/^0+(?=\d)/, "");

  const percentFraction = padded
    .slice(2)
    .replace(/0+$/, "")
    .padEnd(2, "0");

  return `${formatAmount(
    `${sign}${percentInteger}.${percentFraction}`,
  )} %`;
}

function exceedsBalance(amount: string, balance: string): boolean {
  const [amountInteger, amountFraction = ""] = amount.split(".");
  const [balanceInteger, balanceFraction = ""] = balance.split(".");

  const left = amountInteger.replace(/^0+(?=\d)/, "");
  const right = balanceInteger.replace(/^0+(?=\d)/, "");

  if (left.length !== right.length) {
    return left.length > right.length;
  }

  if (left !== right) {
    return left > right;
  }

  const decimals = Math.max(
    amountFraction.length,
    balanceFraction.length,
  );

  return (
    amountFraction.padEnd(decimals, "0") >
    balanceFraction.padEnd(decimals, "0")
  );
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

function getErrorMessage(
  error: unknown,
  confirming: boolean,
): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return confirming
        ? "Tu sesión no está disponible. Volvé a iniciar sesión para recuperar el resultado."
        : "Tu sesión no está disponible. Volvé a iniciar sesión.";
    }

    if (error.status === 503) {
      return confirming
        ? "No hay cotizaciones disponibles. Conservamos la solicitud para reintentar con los mismos datos."
        : "No hay una cotización vigente para consultar. Intentá más tarde.";
    }

    if ([400, 404, 409, 422].includes(error.status)) {
      return error.message;
    }
  }

  return confirming
    ? "No pudimos confirmar el resultado. Recuperá la solicitud pendiente sin iniciar otra operación."
    : "No pudimos obtener la vista previa. Intentá nuevamente.";
}

function readPending(
  storageKey: string | null,
): CreateExchangeParams | null {
  if (!storageKey) return null;

  try {
    const raw = sessionStorage.getItem(storageKey);

    if (!raw) return null;

    const data: unknown = JSON.parse(raw);

    if (
      !data ||
      typeof data !== "object" ||
      !("from" in data) ||
      !("to" in data) ||
      !("amount" in data) ||
      !("idempotency_key" in data) ||
      typeof data.from !== "string" ||
      typeof data.to !== "string" ||
      typeof data.amount !== "string" ||
      typeof data.idempotency_key !== "string" ||
      !currencies.includes(data.from) ||
      !currencies.includes(data.to) ||
      data.from === data.to ||
      !/^\d+(?:\.\d+)?$/.test(data.amount) ||
      !/[1-9]/.test(data.amount) ||
      data.idempotency_key.length < 8 ||
      data.idempotency_key.length > 64
    ) {
      return null;
    }

    return {
      from: data.from as TradeCurrency,
      to: data.to as TradeCurrency,
      amount: data.amount,
      idempotency_key: data.idempotency_key,
    };
  } catch {
    return null;
  }
}

function removePending(storageKey: string) {
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // El resultado del backend no depende de este borrado.
  }
}

export default function SwapPage() {
  useDocumentTitle("Intercambiar | Refugio");

  const { user } = useAuth();

  return (
    <SwapContent
      key={user?.uid ?? "without-session"}
      userId={user?.uid ?? null}
    />
  );
}

function SwapContent({ userId }: { userId: string | null }) {
  // Compartida con Comprar/Vender para recuperar la misma solicitud.
  const storageKey = userId
    ? `refugio:pending-exchange:${userId}`
    : null;

  const [pairIndex, setPairIndex] = useState(0);
  const [amount, setAmount] = useState("");

  const [balances, setBalances] = useState<WalletBalance[]>([]);
  const [walletStatus, setWalletStatus] = useState<
    "loading" | "success" | "error"
  >("loading");
  const [walletAttempt, setWalletAttempt] = useState(0);

  const [quote, setQuote] = useState<ExchangeQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [amountError, setAmountError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [accepted, setAccepted] = useState(false);

  const [pending, setPending] = useState<CreateExchangeParams | null>(
    () => readPending(storageKey),
  );
  const [confirming, setConfirming] = useState(false);
  const [confirmationError, setConfirmationError] = useState("");
  const [result, setResult] = useState<ExchangeResult | null>(null);

  const amountInput = useRef<HTMLInputElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  const quoteController = useRef<AbortController | null>(null);
  const quotePending = useRef(false);
  const confirmationPending = useRef(false);
  const mounted = useRef(false);

  const pair = swapPairs[pairIndex];
  const locked = quoting || confirming || pending !== null;

  const sourceBalance = balances.find(
    (balance) => balance.currency_code === pair.from,
  );

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      quoteController.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();

    async function loadWallet() {
      setWalletStatus("loading");

      try {
        const response = await getWallet(controller.signal);

        if (!controller.signal.aborted) {
          setBalances(response.wallet.balances);
          setWalletStatus("success");
        }
      } catch {
        if (!controller.signal.aborted) {
          setWalletStatus("error");
        }
      }
    }

    void loadWallet();

    return () => controller.abort();
  }, [walletAttempt, userId]);

  useEffect(() => {
    const heading = result
      ? resultHeading.current
      : quote
        ? previewHeading.current
        : null;

    if (!heading) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    heading.focus({ preventScroll: true });
    heading.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }, [quote, result]);

  function clearPreview() {
    setQuote(null);
    setAccepted(false);
    setAmountError("");
    setRequestError("");
    setConfirmationError("");
    setResult(null);
  }

  function editOperation() {
    if (locked) return;

    clearPreview();

    window.requestAnimationFrame(() => {
      amountInput.current?.focus();
    });
  }

  function changePair(nextIndex: number) {
    if (locked) return;

    setPairIndex(nextIndex);
    setAmount("");
    clearPreview();
  }

  function reversePair() {
    const nextIndex = swapPairs.findIndex(
      (option) =>
        option.from === pair.to && option.to === pair.from,
    );

    if (nextIndex >= 0) {
      changePair(nextIndex);
    }
  }

  function showAmountError(message: string) {
    setAmountError(message);
    amountInput.current?.focus();
  }

  async function handlePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      quotePending.current ||
      confirmationPending.current ||
      pending
    ) {
      return;
    }

    setAccepted(false);
    setAmountError("");
    setRequestError("");
    setConfirmationError("");
    setResult(null);

    const normalizedAmount = amount.trim().replace(",", ".");

    if (!/^\d+(?:\.\d+)?$/.test(normalizedAmount)) {
      setQuote(null);
      showAmountError(
        "Ingresá un monto válido, sin separadores de miles. Podés usar coma o punto decimal.",
      );
      return;
    }

    if (!/[1-9]/.test(normalizedAmount)) {
      setQuote(null);
      showAmountError("El monto debe ser mayor que cero.");
      return;
    }

    if (!sourceBalance || walletStatus !== "success") {
      setQuote(null);
      setRequestError(
        "Necesitamos consultar tu saldo antes de continuar.",
      );
      return;
    }

    const decimals = normalizedAmount.split(".")[1]?.length ?? 0;

    if (decimals > sourceBalance.decimals) {
      setQuote(null);
      showAmountError(
        `${pair.from} admite hasta ${sourceBalance.decimals} decimales.`,
      );
      return;
    }

    if (exceedsBalance(normalizedAmount, sourceBalance.amount)) {
      setQuote(null);
      showAmountError("El monto supera tu saldo disponible.");
      return;
    }

    const controller = new AbortController();

    quoteController.current = controller;
    quotePending.current = true;
    setQuoting(true);

    try {
      const response = await getExchangeQuote(
        {
          from: pair.from,
          to: pair.to,
          amount: normalizedAmount,
        },
        controller.signal,
      );

      if (!controller.signal.aborted && mounted.current) {
        setQuote(response.quote);
      }
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) {
        setQuote(null);
        setRequestError(getErrorMessage(error, false));
      }
    } finally {
      quotePending.current = false;

      if (!controller.signal.aborted && mounted.current) {
        setQuoting(false);
      }
    }
  }

  async function handleConfirm() {
    if (confirmationPending.current || quotePending.current) return;

    if (!storageKey) {
      setConfirmationError(
        "Tu sesión no está disponible. Volvé a iniciar sesión.",
      );
      return;
    }

    let operation = pending;

    if (!operation) {
      if (!quote || !accepted || quote.stale) return;

      if (walletStatus !== "success") {
        setConfirmationError(
          "Actualizá tu saldo antes de confirmar.",
        );
        return;
      }

      operation = {
        from: quote.from_currency,
        to: quote.to_currency,
        amount: quote.from_amount,
        idempotency_key: window.crypto.randomUUID(),
      };

      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify(operation),
        );
      } catch {
        setConfirmationError(
          "No pudimos preparar el intercambio. Habilitá el almacenamiento de la pestaña e intentá nuevamente.",
        );
        return;
      }

      setPending(operation);
    }

    confirmationPending.current = true;
    setConfirming(true);
    setConfirmationError("");

    try {
      const response = await createExchange(operation);

      removePending(storageKey);

      if (!mounted.current) return;

      setResult(response);
      setPending(null);
      setQuote(null);
      setAccepted(false);
      setAmount("");
      setWalletAttempt((value) => value + 1);
    } catch (error) {
      if (!mounted.current) return;

      setConfirmationError(getErrorMessage(error, true));

      const rejected =
        error instanceof ApiError &&
        [400, 404, 409, 422].includes(error.status);

      if (rejected) {
        removePending(storageKey);
        setPending(null);
        setQuote(null);
        setAccepted(false);
        setWalletAttempt((value) => value + 1);
      }
    } finally {
      confirmationPending.current = false;

      if (mounted.current) {
        setConfirming(false);
      }
    }
  }

  return (
    <AppLayout>
      <div className="mx-auto min-w-0 max-w-5xl">
        <header className="mb-8">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Intercambiar
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Convertí ARS y USD o intercambiá USDT y BTC.
            Revisá las condiciones antes de confirmar.
          </p>
        </header>

        {result && (
          <section
            aria-labelledby="swap-result-title"
            className="mb-6 rounded-3xl border border-line bg-success-surface p-5 sm:p-6"
          >
            <h2
              ref={resultHeading}
              id="swap-result-title"
              tabIndex={-1}
              className="scroll-mt-6 rounded-md text-xl font-bold text-success"
            >
              {result.replayed
                ? "Operación recuperada"
                : "Intercambio realizado"}
            </h2>

            <p className="mt-2 text-sm leading-relaxed">
              {result.replayed
                ? "Recuperamos una operación ya procesada sin volver a modificar los saldos."
                : "La conversión se completó correctamente."}
            </p>

            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">
                  Entregaste
                </dt>
                <dd className="mt-1 wrap-anywhere font-bold tabular-nums">
                  {formatAmount(result.exchange.from_amount)}{" "}
                  {result.exchange.from_currency}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-muted">
                  Recibiste
                </dt>
                <dd className="mt-1 wrap-anywhere font-bold tabular-nums">
                  {formatAmount(result.exchange.to_amount)}{" "}
                  {result.exchange.to_currency}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-muted">
                  Saldo de origen al finalizar la operación
                </dt>
                <dd className="mt-1 wrap-anywhere text-sm tabular-nums">
                  {formatAmount(result.exchange.from_balance_after)}{" "}
                  {result.exchange.from_currency}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-muted">
                  Saldo de destino al finalizar la operación
                </dt>
                <dd className="mt-1 wrap-anywhere text-sm tabular-nums">
                  {formatAmount(result.exchange.to_balance_after)}{" "}
                  {result.exchange.to_currency}
                </dd>
              </div>
            </dl>

            <p className="mt-4 wrap-anywhere text-xs text-muted">
              Operación: {result.exchange.id}
            </p>

            <p className="mt-1 text-xs text-muted">
              Fecha: {formatDate(result.exchange.created_at)}
            </p>

            <Link
              to="/dashboard"
              className="mt-4 inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-bold text-brand hover:bg-brand-soft"
            >
              Ver mi billetera
            </Link>
          </section>
        )}

        {pending && (
          <section
            aria-labelledby="swap-pending-title"
            className="mb-6 rounded-3xl border border-line bg-warning-surface p-5"
          >
            <h2
              id="swap-pending-title"
              className="text-xl font-bold text-warning"
            >
              Conversión pendiente de respuesta
            </h2>

            <p className="mt-2 text-sm leading-relaxed">
              Solicitud: entregar{" "}
              <strong>
                {formatAmount(pending.amount)} {pending.from}
              </strong>{" "}
              para recibir {pending.to}. Recuperá su resultado antes
              de iniciar otra conversión.
            </p>

            <Button
              className="mt-4"
              loading={confirming}
              loadingText="Procesando…"
              onClick={() => {
                void handleConfirm();
              }}
            >
              Recuperar resultado o reintentar
            </Button>
          </section>
        )}

        {confirmationError && (
          <p
            role="alert"
            className="mb-6 rounded-xl bg-danger-surface p-4 text-sm text-danger"
          >
            {confirmationError}
          </p>
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-3">
          <form
            id="swap-form"
            noValidate
            onSubmit={(event) => {
              void handlePreview(event);
            }}
            className={[
              "min-w-0 rounded-3xl border border-line bg-surface p-5 sm:p-7",
              quote ? "lg:col-span-1" : "lg:col-span-2",
            ].join(" ")}
          >
            {quote && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-bold tracking-wider text-brand uppercase">
                    Intercambio
                  </p>
                  <h2 className="mt-2 text-xl font-bold">
                    Tu operación
                  </h2>
                </div>

                <dl className="space-y-4">
                  <div>
                    <dt className="text-xs text-muted">
                      Entregás
                    </dt>
                    <dd className="mt-1 wrap-anywhere text-lg font-bold tabular-nums">
                      {formatAmount(quote.from_amount)}{" "}
                      {quote.from_currency}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-muted">
                      Recibirías aproximadamente
                    </dt>
                    <dd className="mt-1 wrap-anywhere text-lg font-bold text-brand tabular-nums">
                      {formatAmount(quote.to_amount)}{" "}
                      {quote.to_currency}
                    </dd>
                  </div>
                </dl>

                <Button
                  variant="secondary"
                  onClick={editOperation}
                  disabled={locked}
                  className="w-full"
                >
                  Editar operación
                </Button>

                <p className="text-xs leading-relaxed text-muted">
                  Podés cambiar las monedas o el monto antes de
                  confirmar.
                </p>
              </div>
            )}

            <fieldset
              disabled={locked}
              hidden={quote !== null}
              className="min-w-0 space-y-5"
            >
              <legend className="sr-only">
                Configuración del intercambio
              </legend>

              <div>
                <label
                  htmlFor="swap-pair"
                  className="mb-2 block text-sm font-semibold"
                >
                  Monedas del intercambio
                </label>

                <select
                  id="swap-pair"
                  name="swapPair"
                  value={pairIndex}
                  onChange={(event) => {
                    changePair(Number(event.target.value));
                  }}
                  className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2"
                >
                  {swapPairs.map((option, index) => (
                    <option
                      key={`${option.from}-${option.to}`}
                      value={index}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-2xl border border-line bg-page p-4">
                <label
                  htmlFor="swap-amount"
                  className="block text-sm font-semibold"
                >
                  Monto que entregás en {pair.from}
                </label>

                <input
                  ref={amountInput}
                  id="swap-amount"
                  name="swapAmount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    clearPreview();
                  }}
                  aria-invalid={amountError ? true : undefined}
                  aria-describedby={[
                    "swap-amount-hint",
                    "swap-balance",
                    amountError ? "swap-amount-error" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  className={[
                    "mt-3 min-h-12 w-full min-w-0 rounded-xl border",
                    "bg-surface px-3 py-2 text-xl font-bold tabular-nums",
                    amountError ? "border-danger" : "border-line",
                  ].join(" ")}
                />

                <p
                  id="swap-amount-hint"
                  className="mt-2 text-xs text-muted"
                >
                  Sin separadores de miles. Podés usar coma o punto
                  decimal.
                </p>

                {amountError && (
                  <p
                    id="swap-amount-error"
                    role="alert"
                    className="mt-2 text-sm text-danger"
                  >
                    {amountError}
                  </p>
                )}

                <p
                  id="swap-balance"
                  className="mt-3 wrap-anywhere text-xs font-semibold text-muted"
                >
                  {walletStatus === "loading"
                    ? "Consultando saldo…"
                    : walletStatus === "error"
                      ? "Saldo no disponible."
                      : sourceBalance
                        ? `Disponible: ${formatAmount(sourceBalance.amount)} ${pair.from}`
                        : `No hay saldo disponible para ${pair.from}.`}
                </p>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={reversePair}
                  aria-label={`Invertir intercambio: de ${pair.to} a ${pair.from}`}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-bold text-brand hover:bg-brand-soft"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 7a8 8 0 0 0-13-2L4 8" />
                    <path d="M4 3v5h5" />
                    <path d="M4 17a8 8 0 0 0 13 2l3-3" />
                    <path d="M15 16h5v5" />
                  </svg>

                  Invertir monedas
                </button>
              </div>

              <div className="rounded-2xl border border-brand/15 bg-brand-soft p-4">
                <p className="text-xs text-muted">
                  Recibirás en
                </p>
                <p className="mt-1 text-xl font-extrabold text-brand">
                  {pair.to}
                </p>
                <p className="mt-2 text-xs text-muted">
                  Consultá la vista previa para conocer el importe
                  estimado.
                </p>
              </div>

              <Button
                type="submit"
                loading={quoting}
                loadingText="Consultando…"
                disabled={
                  confirming ||
                  pending !== null ||
                  walletStatus !== "success" ||
                  !sourceBalance ||
                  !amount.trim()
                }
                className="w-full"
              >
                Ver vista previa
              </Button>
            </fieldset>

            {walletStatus === "error" && (
              <div className="mt-4">
                <p role="alert" className="text-sm text-danger">
                  No pudimos actualizar tu saldo.
                  {result
                    ? " El intercambio ya fue realizado; reintentá solo la consulta de saldos."
                    : ""}
                </p>

                <Button
                  variant="secondary"
                  className="mt-3"
                  onClick={() => {
                    setWalletAttempt((value) => value + 1);
                  }}
                >
                  Reintentar carga de saldo
                </Button>
              </div>
            )}

            {requestError && (
              <p
                role="alert"
                className="mt-4 rounded-xl bg-danger-surface p-3 text-sm text-danger"
              >
                {requestError}
              </p>
            )}
          </form>

          <aside
            className={[
              "min-w-0 space-y-5",
              quote ? "lg:col-span-2" : "lg:col-span-1",
            ].join(" ")}
          >
            <section
              aria-labelledby="swap-preview-title"
              aria-busy={quoting}
              className="rounded-3xl border border-line bg-surface p-5 sm:p-7"
            >
              <h2
                ref={previewHeading}
                id="swap-preview-title"
                tabIndex={-1}
                className="scroll-mt-6 rounded-md text-xl font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
              >
                Vista previa
              </h2>

              {quoting ? (
                <p
                  role="status"
                  className="mt-4 text-sm leading-relaxed text-muted"
                >
                  Consultando las condiciones del intercambio…
                </p>
              ) : quote ? (
                <div className="mt-5 space-y-5">
                  <div className="rounded-2xl bg-brand-soft p-5">
                    <p className="text-sm text-muted">
                      Recibirías aproximadamente
                    </p>
                    <p className="mt-2 wrap-anywhere text-2xl font-extrabold text-brand tabular-nums sm:text-3xl">
                      {formatAmount(quote.to_amount)}{" "}
                      {quote.to_currency}
                    </p>
                  </div>

                  <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-line p-4">
                      <dt className="text-xs text-muted">
                        Entregás
                      </dt>
                      <dd className="mt-2 wrap-anywhere text-sm font-bold tabular-nums">
                        {formatAmount(quote.from_amount)}{" "}
                        {quote.from_currency}
                      </dd>
                    </div>

                    <div className="rounded-xl border border-line p-4">
                      <dt className="text-xs text-muted">
                        Spread informado
                      </dt>
                      <dd className="mt-2 text-sm font-bold tabular-nums">
                        {formatSpread(quote.spread)}
                      </dd>
                    </div>

                    <div className="rounded-xl border border-line p-4 sm:col-span-2">
                      <dt className="text-xs text-muted">
                        Tasa de referencia
                      </dt>
                      <dd className="mt-2 wrap-anywhere text-sm font-semibold tabular-nums">
                        1 {quote.from_currency} ={" "}
                        {formatAmount(quote.rate)}{" "}
                        {quote.to_currency}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs text-muted">
                        Fuente
                      </dt>
                      <dd className="mt-1 wrap-anywhere text-xs">
                        {quote.rate_source}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs text-muted">
                        Cotización consultada
                      </dt>
                      <dd className="mt-1 text-xs">
                        {formatDate(quote.rate_fetched_at)}
                      </dd>
                    </div>
                  </dl>

                  {quote.stale ? (
                    <p
                      role="alert"
                      className="rounded-xl bg-warning-surface p-3 text-sm text-warning"
                    >
                      La referencia está desactualizada. Actualizá la
                      vista previa antes de continuar.
                    </p>
                  ) : (
                    <label
                      htmlFor="swap-accept"
                      className="flex items-start gap-3 rounded-xl border border-line bg-page p-4 text-sm leading-relaxed"
                    >
                      <input
                        id="swap-accept"
                        name="acceptSwapRate"
                        type="checkbox"
                        checked={accepted}
                        disabled={locked}
                        onChange={(event) => {
                          setAccepted(event.target.checked);
                        }}
                        className="mt-1 size-4 shrink-0 accent-brand"
                      />

                      <span>
                        Entiendo que el importe recibido es estimado.
                        El intercambio se ejecuta con la cotización
                        vigente al confirmar y puede variar.
                      </span>
                    </label>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Button
                      type="submit"
                      form="swap-form"
                      variant="secondary"
                      disabled={locked}
                      className="w-full"
                    >
                      Actualizar vista previa
                    </Button>

                    <Button
                      onClick={() => {
                        void handleConfirm();
                      }}
                      loading={confirming}
                      loadingText="Confirmando…"
                      disabled={
                        !accepted ||
                        Boolean(quote.stale) ||
                        locked ||
                        walletStatus !== "success"
                      }
                      className="w-full"
                    >
                      Confirmar intercambio
                    </Button>
                  </div>

                  <p className="text-xs leading-relaxed text-muted">
                    Al confirmar se actualizan tus saldos.
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  {pending
                    ? "Recuperá la solicitud pendiente antes de iniciar otro intercambio."
                    : "Elegí las monedas e ingresá el monto para consultar las condiciones."}
                </p>
              )}
            </section>

            <section
              aria-labelledby="swap-help-title"
              className="rounded-3xl border border-line bg-surface p-5"
            >
              <h2
                id="swap-help-title"
                className="text-xl font-bold"
              >
                Antes de confirmar
              </h2>

              <p className="mt-3 text-xs leading-relaxed text-muted">
                Revisá el importe, la tasa y el spread antes de
                confirmar. Si falla la conexión, recuperá la solicitud
                pendiente para evitar duplicados.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}