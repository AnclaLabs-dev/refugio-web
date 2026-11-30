export type ChatRole = "user" | "assistant";

export interface ChatHistoryItem {
  role: ChatRole;
  content: string;
}

export interface ChatReply {
  type: "answer" | "refusal";
  message: string;
  suggestions: string[];
}

export interface ChatResponse {
  reply: ChatReply;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  timestamp: number;
  type?: "answer" | "refusal";
  suggestions?: string[];
  isError?: boolean;
}
