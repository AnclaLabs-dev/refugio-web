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
import { validateOperationAmount } from "../utils/validateOperationAmount";

type TradeMode = "buy" | "sell";
type OperationKind = TradeMode | "operation";
type FiatCurrency = "ARS" | "USD";
type CryptoCurrency = "USDT" | "BTC";

const fiatCurrencies: FiatCurrency[] = ["ARS", "USD"];
const cryptoCurrencies: CryptoCurrency[] = ["USDT", "BTC"];
const allCurrencies: string[] = ["ARS", "USD", "USDT", "BTC"];

interface OperationCopy {
  confirmButton: string;
  acceptNotice: string;
  resultHeading: string;
  resultMessage: string;
  walletReloadNotice: string;
}

const OPERATION_COPY: Record<OperationKind, OperationCopy> = {
  buy: {
    confirmButton: "Confirmar compra",
    acceptNotice:
      "La compra se ejecuta con la cotización vigente al confirmar y puede variar.",
    resultHeading: "Compra realizada",
    resultMessage: "La compra se completó correctamente.",
    walletReloadNotice:
      " La compra ya fue realizada; reintentá solo la consulta de saldos.",
  },
  sell: {
    confirmButton: "Confirmar venta",
    acceptNotice:
      "La venta se ejecuta con la cotización vigente al confirmar y puede variar.",
    resultHeading: "Venta realizada",
    resultMessage: "La venta se completó correctamente.",
    walletReloadNotice:
      " La venta ya fue realizada; reintentá solo la consulta de saldos.",
  },
  operation: {
    confirmButton: "Confirmar operación",
    acceptNotice:
      "La operación se ejecuta con la cotización vigente al confirmar y puede variar.",
    resultHeading: "Operación realizada",
    resultMessage: "La operación se completó correctamente.",
    walletReloadNotice:
      " La operación ya fue realizada; reintentá solo la consulta de saldos.",
  },
};

function isFiat(currency: TradeCurrency): currency is FiatCurrency {
  return (fiatCurrencies as readonly string[]).includes(currency);
}

function isCrypto(
  currency: TradeCurrency,
): currency is CryptoCurrency {
  return (cryptoCurrencies as readonly string[]).includes(currency);
}

function resolveOperationKind(
  from: TradeCurrency,
  to: TradeCurrency,
  type?: string,
): OperationKind {
  if (isFiat(from) && isCrypto(to)) return "buy";
  if (isCrypto(from) && isFiat(to)) return "sell";
  if (type === "BUY") return "buy";
  if (type === "SELL") return "sell";
  return "operation";
}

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
  const paddedFraction = fraction.padEnd(2, "0");

  const percentInteger = `${integer}${paddedFraction.slice(0, 2)}`
    .replace(/^0+(?=\d)/, "");

  const percentFraction = paddedFraction
    .slice(2)
    .replace(/0+$/, "")
    .padEnd(2, "0");

  return `${formatAmount(
    `${sign}${percentInteger}.${percentFraction}`,
  )} %`;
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

function getQuoteError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Tu sesión no está disponible. Volvé a iniciar sesión.";
    }

    if (error.status === 503) {
      return "No hay una cotización vigente para operar. Intentá más tarde.";
    }

    if (error.status === 400 || error.status === 422) {
      return error.message;
    }
  }

  return "No pudimos obtener la vista previa. Intentá nuevamente.";
}

function getConfirmationError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Tu sesión no está disponible. Volvé a iniciar sesión para recuperar el resultado.";
    }

    if (error.status === 503) {
      return "El servicio de cotizaciones no está disponible. Conservamos la operación para reintentar con los mismos datos.";
    }

    if ([400, 404, 409, 422].includes(error.status)) {
      return error.message;
    }
  }

  return (
    "No pudimos confirmar el resultado de la solicitud. " +
    "Recuperá la operación pendiente antes de iniciar otra."
  );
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
      !allCurrencies.includes(data.from) ||
      !allCurrencies.includes(data.to) ||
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

export default function TradePage() {
  useDocumentTitle(
    "Comprar y Vender | Refugio",
    "Simulá compras y ventas entre monedas fiat y criptomonedas con vista previa de tasas transparentes en Refugio.",
  );

  const { user } = useAuth();

  return (
    <TradeContent
      key={user?.uid ?? "without-session"}
      userId={user?.uid ?? null}
    />
  );
}

function TradeContent({ userId }: { userId: string | null }) {
  const storageKey = userId
    ? `refugio:pending-exchange:${userId}`
    : null;

  const [mode, setMode] = useState<TradeMode>("buy");
  const [fiat, setFiat] = useState<FiatCurrency>("ARS");
  const [crypto, setCrypto] = useState<CryptoCurrency>("USDT");
  const [amount, setAmount] = useState("");
  const [amountBlurred, setAmountBlurred] = useState(false);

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

  const from: TradeCurrency = mode === "buy" ? fiat : crypto;
  const to: TradeCurrency = mode === "buy" ? crypto : fiat;
  const locked = quoting || confirming || pending !== null;

  const sourceCurrencies =
    mode === "buy" ? fiatCurrencies : cryptoCurrencies;

  const destinationCurrencies =
    mode === "buy" ? cryptoCurrencies : fiatCurrencies;

  const sourceBalance = balances.find(
    (balance) => balance.currency_code === from,
  );

  const amountValidation = validateOperationAmount(
    amount,
    from,
    walletStatus === "success" ? sourceBalance : undefined,
  );

  const incompleteDecimal = /^\d+[.,]$/.test(amount.trim());

  const liveAmountError =
    amount.trim() && (!incompleteDecimal || amountBlurred)
      ? amountValidation.error
      : "";

  const displayedAmountError = amountError || liveAmountError;

  const canPreview =
    !locked &&
    walletStatus === "success" &&
    amountValidation.isValid;

  const previewCopy =
    OPERATION_COPY[
      quote
        ? resolveOperationKind(
            quote.from_currency,
            quote.to_currency,
            quote.type,
          )
        : mode
    ];

  const resultCopy = result
    ? OPERATION_COPY[
        resolveOperationKind(
          result.exchange.from_currency,
          result.exchange.to_currency,
          result.exchange.type,
        )
      ]
    : null;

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

  function changeMode(nextMode: TradeMode) {
    if (locked) return;

    setMode(nextMode);
    setAmount("");
    setAmountBlurred(false);
    clearPreview();
  }

  function changeSource(currency: string) {
    if (locked) return;

    if (mode === "buy") {
      setFiat(currency as FiatCurrency);
    } else {
      setCrypto(currency as CryptoCurrency);
    }

    setAmount("");
    setAmountBlurred(false);
    clearPreview();
  }

  function changeDestination(currency: string) {
    if (locked) return;

    if (mode === "buy") {
      setCrypto(currency as CryptoCurrency);
    } else {
      setFiat(currency as FiatCurrency);
    }

    setAmount("");
    setAmountBlurred(false);
    clearPreview();
  }

  function showAmountError(message: string) {
    setAmountError(message);

    window.requestAnimationFrame(() => {
      amountInput.current?.focus();
    });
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
    setAmountBlurred(true);
    setRequestError("");
    setConfirmationError("");
    setResult(null);

    // Se valida también al enviar, aunque el botón esté deshabilitado.
    const validation = validateOperationAmount(
      amount,
      from,
      walletStatus === "success" ? sourceBalance : undefined,
    );

    if (!validation.normalizedAmount) {
      setQuote(null);
      showAmountError("Ingresá el monto que querés entregar.");
      return;
    }

    if (validation.error) {
      setQuote(null);
      showAmountError(validation.error);
      return;
    }

    if (!validation.isValid) {
      setQuote(null);
      setRequestError(
        "Necesitamos consultar tu saldo antes de continuar.",
      );
      return;
    }

    const controller = new AbortController();

    quoteController.current = controller;
    quotePending.current = true;
    setQuoting(true);

    try {
      const response = await getExchangeQuote(
        {
          from,
          to,
          amount: validation.normalizedAmount,
        },
        controller.signal,
      );

      if (!controller.signal.aborted && mounted.current) {
        setQuote(response.quote);
      }
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) {
        setQuote(null);
        setRequestError(getQuoteError(error));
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
          "No pudimos preparar la operación en este navegador. Habilitá el almacenamiento de la pestaña e intentá nuevamente.",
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
      setAmountBlurred(false);
      setWalletAttempt((value) => value + 1);
    } catch (error) {
      if (!mounted.current) return;

      setConfirmationError(getConfirmationError(error));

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
      <div className="mx-auto min-w-0 max-w-5xl space-y-6">
        <header>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Comprar y vender
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Elegí qué entregás y qué recibís, revisá la vista previa
            y confirmá la operación.
          </p>
        </header>

        {result && resultCopy && (
          <section
            aria-labelledby="trade-result-title"
            className="rounded-2xl border border-line bg-success-surface p-5 shadow-xs sm:p-6"
          >
            <h2
              ref={resultHeading}
              id="trade-result-title"
              tabIndex={-1}
              className="scroll-mt-6 rounded-md text-xl font-bold text-success"
            >
              {result.replayed
                ? "Operación recuperada"
                : resultCopy.resultHeading}
            </h2>

            <p className="mt-2 text-sm leading-relaxed">
              {result.replayed
                ? "Esta operación ya estaba procesada. Recuperamos su resultado sin volver a modificar tus saldos."
                : resultCopy.resultMessage}
            </p>

            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Entregaste</dt>
                <dd className="mt-1 wrap-anywhere font-bold tabular-nums">
                  {formatAmount(result.exchange.from_amount)}{" "}
                  {result.exchange.from_currency}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-muted">Recibiste</dt>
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
            aria-labelledby="trade-pending-title"
            className="rounded-2xl border border-line bg-warning-surface p-5 shadow-xs sm:p-6"
          >
            <h2
              id="trade-pending-title"
              className="text-xl font-bold text-warning"
            >
              Operación pendiente de respuesta
            </h2>

            <p className="mt-2 text-sm leading-relaxed">
              Solicitud: entregar{" "}
              <strong>
                {formatAmount(pending.amount)} {pending.from}
              </strong>{" "}
              para recibir {pending.to}. Conservamos los datos
              originales para consultar su resultado sin crear otra
              operación.
            </p>

            <Button
              className="mt-4"
              onClick={() => {
                void handleConfirm();
              }}
              loading={confirming}
              loadingText="Procesando…"
            >
              Recuperar resultado o reintentar
            </Button>
          </section>
        )}

        {confirmationError && (
          <p
            role="alert"
            className="rounded-xl bg-danger-surface p-4 text-sm text-danger"
          >
            {confirmationError}
          </p>
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <form
            id="trade-form"
            onSubmit={(event) => {
              void handlePreview(event);
            }}
            noValidate
            className={[
              "min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-xs sm:p-6",
              quote ? "lg:col-span-1" : "lg:col-span-2",
            ].join(" ")}
          >
            {quote && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-bold tracking-wider text-brand uppercase">
                    {mode === "buy" ? "Compra" : "Venta"}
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
                Configuración de compra o venta
              </legend>

              <div
                role="group"
                aria-label="Tipo de operación"
                className="grid grid-cols-2 gap-1 rounded-xl bg-surface-soft p-1"
              >
                {([
                  { value: "buy", label: "Comprar" },
                  { value: "sell", label: "Vender" },
                ] as const).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={mode === option.value}
                    onClick={() => changeMode(option.value)}
                    className={[
                      "min-h-11 rounded-lg px-3 py-2 text-sm font-bold",
                      mode === option.value
                        ? "bg-surface text-brand shadow-sm"
                        : "text-muted hover:text-ink",
                    ].join(" ")}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="trade-from"
                    className="mb-2 block text-sm font-semibold"
                  >
                    Entregás
                    <span className="ml-2 text-xs font-normal text-muted">
                      {mode === "buy"
                        ? "Moneda fiat"
                        : "Criptomoneda"}
                    </span>
                  </label>

                  <select
                    id="trade-from"
                    name="fromCurrency"
                    value={from}
                    onChange={(event) => {
                      changeSource(event.target.value);
                    }}
                    className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2"
                  >
                    {sourceCurrencies.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="trade-to"
                    className="mb-2 block text-sm font-semibold"
                  >
                    Recibís
                    <span className="ml-2 text-xs font-normal text-muted">
                      {mode === "buy"
                        ? "Criptomoneda"
                        : "Moneda fiat"}
                    </span>
                  </label>

                  <select
                    id="trade-to"
                    name="toCurrency"
                    value={to}
                    onChange={(event) => {
                      changeDestination(event.target.value);
                    }}
                    className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2"
                  >
                    {destinationCurrencies.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-page p-4">
                <label
                  htmlFor="trade-amount"
                  className="block text-sm font-semibold"
                >
                  Monto que entregás en {from}
                </label>

                <input
                  ref={amountInput}
                  id="trade-amount"
                  name="amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setAmountBlurred(false);
                    clearPreview();
                  }}
                  onBlur={() => {
                    setAmountBlurred(true);
                  }}
                  aria-describedby={[
                    "trade-amount-hint",
                    "trade-balance",
                    displayedAmountError ? "trade-amount-error" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-invalid={
                    displayedAmountError ? true : undefined
                  }
                  placeholder="0"
                  className={[
                    "mt-3 min-h-12 w-full min-w-0 rounded-xl border",
                    "bg-surface px-3 py-2 text-xl font-bold tabular-nums",
                    displayedAmountError
                      ? "border-danger"
                      : "border-line",
                  ].join(" ")}
                />

                <p
                  id="trade-amount-hint"
                  className="mt-2 text-xs text-muted"
                >
                  Sin separadores de miles. Podés usar coma o punto
                  decimal. Recibirás {to}.
                </p>

                {displayedAmountError && (
                  <p
                    id="trade-amount-error"
                    role="alert"
                    className="mt-2 text-sm text-danger"
                  >
                    {displayedAmountError}
                  </p>
                )}

                <p
                  id="trade-balance"
                  className="mt-3 wrap-anywhere text-xs font-semibold text-muted"
                >
                  {walletStatus === "loading"
                    ? "Consultando saldo…"
                    : walletStatus === "error"
                      ? "Saldo no disponible."
                      : sourceBalance
                        ? `Disponible: ${formatAmount(sourceBalance.amount)} ${from}`
                        : `No hay un saldo disponible para ${from}.`}
                </p>
              </div>

              <Button
                type="submit"
                loading={quoting}
                loadingText="Consultando…"
                disabled={!canPreview}
                className="w-full"
              >
                Ver vista previa
              </Button>
            </fieldset>

            {walletStatus === "error" && (
              <div className="mt-4">
                <p role="alert" className="text-sm text-danger">
                  No pudimos actualizar tu saldo.
                  {resultCopy ? resultCopy.walletReloadNotice : ""}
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
              "min-w-0 space-y-6",
              quote ? "lg:col-span-2" : "lg:col-span-1",
            ].join(" ")}
          >
            <section
              aria-labelledby="trade-preview-title"
              aria-busy={quoting}
              className="rounded-2xl border border-line bg-surface p-5 shadow-xs sm:p-6"
            >
              <h2
                ref={previewHeading}
                id="trade-preview-title"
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
                  Consultando las condiciones de la operación…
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
                      <dt className="text-xs text-muted">Fuente</dt>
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
                      Esta referencia está desactualizada.
                      Actualizá la vista previa antes de continuar.
                    </p>
                  ) : (
                    <label
                      htmlFor="trade-accept"
                      className="flex items-start gap-3 rounded-xl border border-line bg-page p-4 text-sm leading-relaxed"
                    >
                      <input
                        id="trade-accept"
                        name="acceptCurrentRate"
                        type="checkbox"
                        checked={accepted}
                        disabled={locked}
                        onChange={(event) => {
                          setAccepted(event.target.checked);
                        }}
                        className="mt-1 size-4 shrink-0 accent-brand"
                      />

                      <span>
                        Entiendo que el importe recibido es estimado.{" "}
                        {previewCopy.acceptNotice}
                      </span>
                    </label>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Button
                      type="submit"
                      form="trade-form"
                      variant="secondary"
                      disabled={!canPreview}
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
                      {previewCopy.confirmButton}
                    </Button>
                  </div>

                  <p className="text-xs leading-relaxed text-muted">
                    Al confirmar se actualizan tus saldos.
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  {pending
                    ? "Recuperá el resultado de la solicitud pendiente antes de iniciar otra."
                    : "Completá el formulario para consultar cuánto recibirías y revisar la tasa aplicada."}
                </p>
              )}
            </section>

            <section
              aria-labelledby="trade-help-title"
              className="rounded-2xl border border-line bg-surface p-5 shadow-xs sm:p-6"
            >
              <h2
                id="trade-help-title"
                className="text-xl font-bold"
              >
                Si se interrumpe la conexión
              </h2>

              <p className="mt-3 text-xs leading-relaxed text-muted">
                Si la conexión falla al confirmar, recuperá la
                solicitud pendiente para evitar crear una operación
                duplicada.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}