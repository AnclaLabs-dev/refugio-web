import { apiFetch, ApiError } from "./api";
import type { ChatHistoryItem, ChatReply, ChatResponse } from "../types/chat";

export { ApiError };

export const MAX_CHAT_MESSAGE_LENGTH = 500;
export const MAX_HISTORY_ITEMS = 10;

/**
 * Envía un mensaje al Asistente Refugio junto con los últimos mensajes
 * del historial de la sesión actual.
 */
export async function sendChatMessage(
  message: string,
  history: ChatHistoryItem[] = []
): Promise<ChatReply> {
  const trimmed = message.trim();
  if (!trimmed) {
    throw new Error("El mensaje no puede estar vacío");
  }

  // El backend acepta como máximo 10 mensajes en el historial
  const sanitizedHistory = history
    .slice(-MAX_HISTORY_ITEMS)
    .map((item) => ({
      role: item.role,
      content: item.content.slice(0, 2000),
    }));

  const response = await apiFetch<ChatResponse>("/chat", {
    method: "POST",
    body: JSON.stringify({
      message: trimmed.slice(0, MAX_CHAT_MESSAGE_LENGTH),
      history: sanitizedHistory,
    }),
  });

  return response.reply;
}
