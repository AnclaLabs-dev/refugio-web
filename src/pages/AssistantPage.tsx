import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
import { ConfirmModal } from "../components/ui/ConfirmModal";
import { useAuth } from "../context/AuthContext";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import {
  ChatMessageItem,
  ChatTypingIndicator,
  ChatSuggestions,
  ChatRateLimitBanner,
} from "../components/chat";
import {
  sendChatMessage,
  MAX_CHAT_MESSAGE_LENGTH,
  ApiError,
} from "../services/chat";
import type { ChatMessage, ChatHistoryItem } from "../types/chat";

const DEFAULT_SUGGESTIONS = [
  "¿Cómo están las cotizaciones hoy?",
  "¿Cómo organizo mis ahorros entre pesos y dólares?",
  "¿Qué significa hacer un swap en Refugio?",
  "Consejos para armar un fondo de emergencia",
];

const INITIAL_MESSAGE: ChatMessage = {
  id: "initial-welcome",
  role: "assistant",
  content:
    "¡Hola! Soy tu asistente financiero en **Refugio**.\n\nPuedo ayudarte a consultar tus cotizaciones, entender tus movimientos y darte recomendaciones claras sobre ahorro y finanzas personales sin complicaciones.\n\n¿En qué te puedo asesorar hoy?",
  timestamp: Date.now(),
  type: "answer",
  suggestions: DEFAULT_SUGGESTIONS,
};

export default function AssistantPage() {
  useDocumentTitle(
    "Asistente Refugio | Refugio",
    "Consultá dudas sobre tus finanzas personales, cotizaciones y uso de Refugio con el asistente educativo con IA.",
  );

  const { user } = useAuth();
  const storageKey = `refugio_chat_session_${user?.uid ?? "guest"}`;

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);

      if (saved) {
        const parsed = JSON.parse(saved);

        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (error) {
      console.warn(
        "No se pudo cargar el historial de chat de sessionStorage",
        error,
      );
    }

    return [INITIAL_MESSAGE];
  });

  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [rateLimitCooldown, setRateLimitCooldown] = useState(0);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages));
    } catch (error) {
      console.warn(
        "No se pudo guardar el chat en sessionStorage",
        error,
      );
    }
  }, [messages, storageKey]);

  useEffect(() => {
    if (rateLimitCooldown <= 0) return;

    const timer = setInterval(() => {
      setRateLimitCooldown((previous) => {
        if (previous <= 1) {
          clearInterval(timer);
          return 0;
        }

        return previous - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [rateLimitCooldown]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, isTyping]);

  const lastAssistantMessage = [...messages]
    .reverse()
    .find((message) => message.role === "assistant" && !message.isError);

  const currentSuggestions =
    lastAssistantMessage?.suggestions &&
    lastAssistantMessage.suggestions.length > 0
      ? lastAssistantMessage.suggestions
      : DEFAULT_SUGGESTIONS;

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();

    if (!text || isTyping || rateLimitCooldown > 0) return;
    if (text.length > MAX_CHAT_MESSAGE_LENGTH) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: "user",
      content: text,
      timestamp: Date.now(),
    };

    const validHistory: ChatHistoryItem[] = messages
      .filter((message) => !message.isError)
      .map((message) => ({
        role: message.role,
        content: message.content,
      }));

    setMessages((previous) => [...previous, userMessage]);
    setInput("");
    setIsTyping(true);

    try {
      const reply = await sendChatMessage(text, validHistory);

      const assistantMessage: ChatMessage = {
        id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        content: reply.message,
        timestamp: Date.now(),
        type: reply.type,
        suggestions: reply.suggestions,
      };

      setMessages((previous) => [...previous, assistantMessage]);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 429) {
        const waitSeconds =
          error.retryAfter && error.retryAfter > 0
            ? error.retryAfter
            : 60;

        setRateLimitCooldown(waitSeconds);

        const rateLimitMessage: ChatMessage = {
          id: `rate-limit-${Date.now()}`,
          role: "assistant",
          content:
            error.message ||
            `Alcanzaste el límite de consultas (10 mensajes por minuto). Por favor esperá ${waitSeconds} segundos para volver a enviar.`,
          timestamp: Date.now(),
          isError: true,
        };

        setMessages((previous) => [...previous, rateLimitMessage]);
      } else {
        const errorText =
          error instanceof ApiError
            ? error.message
            : "Ocurrió un error inesperado al comunicarnos con el asistente. Por favor, intentá nuevamente en unos instantes.";

        const errorMessage: ChatMessage = {
          id: `error-${Date.now()}`,
          role: "assistant",
          content: errorText,
          timestamp: Date.now(),
          isError: true,
        };

        setMessages((previous) => [...previous, errorMessage]);
      }
    } finally {
      setIsTyping(false);
      inputRef.current?.focus();
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleSendMessage();
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSendMessage();
    }
  };

  const hasConversation = messages.some(
    (message) => message.role === "user",
  );

  const handleOpenResetModal = () => {
    if (!hasConversation || isTyping) return;
    setIsResetModalOpen(true);
  };

  const handleCloseResetModal = useCallback(() => {
    setIsResetModalOpen(false);
  }, []);

  const handleConfirmResetChat = () => {
    const freshMessage: ChatMessage = {
      ...INITIAL_MESSAGE,
      timestamp: Date.now(),
    };

    setMessages([freshMessage]);
    setIsResetModalOpen(false);

    try {
      sessionStorage.removeItem(storageKey);
    } catch (error) {
      console.warn("No se pudo limpiar sessionStorage", error);
    }

    setRateLimitCooldown(0);
    inputRef.current?.focus();
  };

  const isSendDisabled =
    !input.trim() ||
    isTyping ||
    rateLimitCooldown > 0 ||
    input.length > MAX_CHAT_MESSAGE_LENGTH;

  return (
    <AppLayout
      userName={user?.displayName || user?.email || undefined}
    >
      <div className="mx-auto min-w-0 max-w-5xl space-y-6">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                Asistente Refugio
              </h1>

              <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand">
                <span className="size-1.5 rounded-full bg-brand" />
                IA en vivo
              </span>
            </div>

            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
              Tu copiloto financiero inteligente. Consultas sobre tus
              balances, cotizaciones y educación financiera.
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            onClick={handleOpenResetModal}
            disabled={isTyping || !hasConversation}
            className="flex shrink-0 items-center gap-1.5 self-start text-sm font-medium text-muted hover:text-ink"
            title={
              hasConversation
                ? "Reiniciar chat"
                : "Enviá un mensaje para poder reiniciar el chat"
            }
          >
            <svg
              className="size-4"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
              />
            </svg>

            Reiniciar chat
          </Button>
        </header>

        <div className="flex min-h-135 max-h-[75vh] flex-col rounded-2xl border border-line bg-surface shadow-xs sm:max-h-[78vh]">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:space-y-5 sm:p-6">
            {messages.map((message) => (
              <ChatMessageItem
                key={message.id}
                message={message}
                user={user}
              />
            ))}

            {isTyping && <ChatTypingIndicator />}

            <div ref={messagesEndRef} />
          </div>

          {rateLimitCooldown > 0 && (
            <div className="px-4 pt-2 sm:px-6">
              <ChatRateLimitBanner
                secondsRemaining={rateLimitCooldown}
              />
            </div>
          )}

          <div className="space-y-3 rounded-b-2xl border-t border-line/80 bg-surface/90 p-4 sm:p-5">
            <ChatSuggestions
              suggestions={currentSuggestions}
              onSelect={(prompt) => handleSendMessage(prompt)}
              disabled={isTyping || rateLimitCooldown > 0}
            />

            <form
              onSubmit={handleSubmit}
              className="space-y-2"
            >
              <div className="flex items-end gap-2 rounded-xl border border-line bg-page p-2 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <label
                  htmlFor="assistant-message"
                  className="sr-only"
                >
                  Tu consulta financiera
                </label>

                <textarea
                  ref={inputRef}
                  id="assistant-message"
                  name="message"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    rateLimitCooldown > 0
                      ? `Esperando ${rateLimitCooldown}s para poder enviar...`
                      : "Escribí tu consulta financiera... (Enter para enviar, Shift+Enter para nueva línea)"
                  }
                  rows={2}
                  disabled={rateLimitCooldown > 0}
                  className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-xs text-ink placeholder:text-muted focus:outline-none disabled:opacity-50 sm:text-sm"
                  maxLength={MAX_CHAT_MESSAGE_LENGTH}
                />

                <Button
                  type="submit"
                  disabled={isSendDisabled}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-4 text-xs font-semibold text-on-brand shadow-xs disabled:opacity-50 sm:text-sm"
                >
                  <span>Enviar</span>

                  <svg
                    className="size-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={2}
                    stroke="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                    />
                  </svg>
                </Button>
              </div>

              <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted">
                <span>
                  Presioná{" "}
                  <kbd className="rounded border border-line bg-surface-soft px-1 py-0.5 font-sans">
                    Enter
                  </kbd>{" "}
                  para enviar
                </span>

                <span
                  className={
                    input.length >= MAX_CHAT_MESSAGE_LENGTH
                      ? "font-semibold text-danger"
                      : input.length > MAX_CHAT_MESSAGE_LENGTH * 0.8
                        ? "font-medium text-warning"
                        : "text-muted"
                  }
                >
                  {input.length}/{MAX_CHAT_MESSAGE_LENGTH}
                </span>
              </div>
            </form>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={isResetModalOpen}
        title="¿Reiniciar conversación?"
        description="Se va a borrar el historial actual del chat y vas a empezar una conversación nueva con el asistente."
        confirmLabel="Reiniciar chat"
        cancelLabel="Cancelar"
        tone="danger"
        icon={
          <svg
            className="size-5"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
            />
          </svg>
        }
        onConfirm={handleConfirmResetChat}
        onCancel={handleCloseResetModal}
      />
    </AppLayout>
  );
}