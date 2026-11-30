import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { AppLayout } from "../components/layout/AppLayout";
import { Button } from "../components/ui/Button";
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
  useDocumentTitle("Asistente Refugio | Refugio");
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
    } catch (e) {
      console.warn("No se pudo cargar el historial de chat de sessionStorage", e);
    }
    return [INITIAL_MESSAGE];
  });

  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [rateLimitCooldown, setRateLimitCooldown] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Guarda en sessionStorage cada vez que cambian los mensajes
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages));
    } catch (e) {
      console.warn("No se pudo guardar el chat en sessionStorage", e);
    }
  }, [messages, storageKey]);

  // Manejo de la cuenta regresiva para el rate limit (Error 429)
  useEffect(() => {
    if (rateLimitCooldown <= 0) return;

    const timer = setInterval(() => {
      setRateLimitCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [rateLimitCooldown]);

  // Scroll automático hacia el final del chat
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  // Obtiene sugerencias contextuales del último mensaje del asistente
  const lastAssistantMessage = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && !m.isError);

  const currentSuggestions =
    lastAssistantMessage?.suggestions && lastAssistantMessage.suggestions.length > 0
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

    // Prepara el historial de contexto para la API (solo user y assistant válidos, sin errores)
    const validHistory: ChatHistoryItem[] = messages
      .filter((m) => !m.isError)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    setMessages((prev) => [...prev, userMessage]);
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

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        // Manejo especial de 429 Too Many Requests
        const waitSeconds = err.retryAfter && err.retryAfter > 0 ? err.retryAfter : 60;
        setRateLimitCooldown(waitSeconds);

        const rateLimitMessage: ChatMessage = {
          id: `rate-limit-${Date.now()}`,
          role: "assistant",
          content:
            err.message ||
            `Alcanzaste el límite de consultas (10 mensajes por minuto). Por favor esperá ${waitSeconds} segundos para volver a enviar.`,
          timestamp: Date.now(),
          isError: true,
        };
        setMessages((prev) => [...prev, rateLimitMessage]);
      } else {
        const errorText =
          err instanceof ApiError
            ? err.message
            : "Ocurrió un error inesperado al comunicarnos con el asistente. Por favor, intentá nuevamente en unos instantes.";

        const errorMessage: ChatMessage = {
          id: `error-${Date.now()}`,
          role: "assistant",
          content: errorText,
          timestamp: Date.now(),
          isError: true,
        };
        setMessages((prev) => [...prev, errorMessage]);
      }
    } finally {
      setIsTyping(false);
      inputRef.current?.focus();
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSendMessage();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleResetChat = () => {
    if (
      messages.length > 1 &&
      !window.confirm("¿Estás seguro de que querés reiniciar la conversación?")
    ) {
      return;
    }
    const freshMessage: ChatMessage = {
      ...INITIAL_MESSAGE,
      timestamp: Date.now(),
    };
    setMessages([freshMessage]);
    try {
      sessionStorage.removeItem(storageKey);
    } catch (e) {
      console.warn("No se pudo limpiar sessionStorage", e);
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
    <AppLayout userName={user?.displayName || user?.email || undefined}>
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Cabecera de la sección */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-line">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-ink">
                Asistente Refugio
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand">
                <span className="size-1.5 rounded-full bg-brand"></span>
                IA en vivo
              </span>
            </div>
            <p className="text-xs sm:text-sm text-muted mt-0.5">
              Tu copiloto financiero inteligente. Consultas sobre tus balances, cotizaciones y educación financiera.
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            onClick={handleResetChat}
            disabled={isTyping}
            className="self-start sm:self-auto text-xs font-medium text-muted hover:text-ink flex items-center gap-1.5"
            title="Reiniciar chat"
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
        </div>

        {/* Ventana de chat */}
        <div className="flex flex-col rounded-2xl border border-line bg-surface shadow-xs min-h-[540px] max-h-[75vh] sm:max-h-[78vh]">
          {/* Lista de mensajes scrolleable */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
            {messages.map((message) => (
              <ChatMessageItem key={message.id} message={message} user={user} />
            ))}

            {isTyping && <ChatTypingIndicator />}

            <div ref={messagesEndRef} />
          </div>

          {/* Banner de Rate Limit si está activo */}
          {rateLimitCooldown > 0 && (
            <div className="px-4 sm:px-6 pt-2">
              <ChatRateLimitBanner secondsRemaining={rateLimitCooldown} />
            </div>
          )}

          {/* Sugerencias contextuales y formulario de input */}
          <div className="border-t border-line/80 bg-surface/90 p-4 sm:p-5 space-y-3 rounded-b-2xl">
            {/* Sugerencias rápidas */}
            <ChatSuggestions
              suggestions={currentSuggestions}
              onSelect={(prompt) => handleSendMessage(prompt)}
              disabled={isTyping || rateLimitCooldown > 0}
            />

            {/* Formulario de envío */}
            <form onSubmit={handleSubmit} className="space-y-2">
              <div className="flex items-end gap-2 rounded-xl border border-line bg-page p-2 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 transition-all">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    rateLimitCooldown > 0
                      ? `Esperando ${rateLimitCooldown}s para poder enviar...`
                      : "Escribe tu consulta financiera... (Enter para enviar, Shift+Enter para nueva línea)"
                  }
                  rows={2}
                  disabled={rateLimitCooldown > 0}
                  className="flex-1 resize-none bg-transparent px-2 py-1 text-xs sm:text-sm text-ink placeholder:text-muted focus:outline-none disabled:opacity-50"
                  maxLength={MAX_CHAT_MESSAGE_LENGTH}
                />

                <Button
                  type="submit"
                  disabled={isSendDisabled}
                  className="h-10 px-4 rounded-lg bg-brand text-on-brand font-semibold text-xs sm:text-sm shrink-0 flex items-center gap-1.5 disabled:opacity-50 shadow-xs"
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

              {/* Barra inferior: contador de caracteres y atajos */}
              <div className="flex items-center justify-between text-[11px] text-muted px-1">
                <span>
                  Presiona <kbd className="font-sans px-1 py-0.5 rounded bg-surface-soft border border-line">Enter</kbd> para enviar
                </span>
                <span
                  className={
                    input.length >= MAX_CHAT_MESSAGE_LENGTH
                      ? "text-danger font-semibold"
                      : input.length > MAX_CHAT_MESSAGE_LENGTH * 0.8
                      ? "text-warning font-medium"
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
    </AppLayout>
  );
}
