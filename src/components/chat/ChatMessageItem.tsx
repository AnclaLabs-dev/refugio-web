import React from "react";
import type { ChatMessage } from "../../types/chat";
import { FormattedMessage } from "./FormattedMessage";
import { UserAvatar } from "../ui/UserAvatar";

interface ChatUserInfo {
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
}

interface ChatMessageItemProps {
  message: ChatMessage;
  user?: ChatUserInfo | null;
}

export const ChatMessageItem: React.FC<ChatMessageItemProps> = ({ message, user }) => {
  const isUser = message.role === "user";
  const formattedTime = new Date(message.timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (isUser) {
    return (
      <div className="flex items-start justify-end gap-2.5 sm:gap-3 group">
        <div className="flex flex-col items-end max-w-[85%] sm:max-w-[75%] space-y-1">
          <div className="rounded-2xl rounded-tr-xs bg-brand text-on-brand p-3.5 sm:p-4 text-xs sm:text-sm leading-relaxed shadow-xs break-words">
            {message.content}
          </div>
          <span className="text-[10px] text-muted pr-1 opacity-70 group-hover:opacity-100 transition-opacity">
            {formattedTime}
          </span>
        </div>
        <UserAvatar
          name={user?.displayName}
          email={user?.email}
          photoURL={user?.photoURL}
          size="sm"
        />
      </div>
    );
  }

  // Mensaje de Asistente
  const isError = message.isError;
  const isRefusal = message.type === "refusal";

  return (
    <div className="flex items-start gap-2.5 sm:gap-3 group">
      <div
        className={`size-8 rounded-full flex items-center justify-center shrink-0 shadow-xs select-none border border-white/20 ${
          isError
            ? "bg-danger text-surface"
            : "bg-brand text-on-brand"
        }`}
        title="Asistente Refugio"
      >
        <svg
          viewBox="0 0 40 40"
          className="size-4.5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M7 34V20a13 13 0 0 1 26 0v14"
            stroke="currentColor"
            strokeWidth={5.5}
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="flex flex-col max-w-[88%] sm:max-w-[80%] space-y-1">
        <div
          className={`rounded-2xl rounded-tl-xs p-3.5 sm:p-4 text-xs sm:text-sm leading-relaxed shadow-xs space-y-2 break-words ${
            isError
              ? "bg-danger-surface text-danger border border-danger/30"
              : "bg-surface-soft border border-line/50 text-ink"
          }`}
        >
          {isRefusal && !isError && (
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-taupe/15 text-muted text-[11px] font-medium mb-1">
              <span className="size-1.5 rounded-full bg-taupe"></span>
              Aviso informativo
            </div>
          )}

          <FormattedMessage content={message.content} />
        </div>
        <span className="text-[10px] text-muted pl-1 opacity-70 group-hover:opacity-100 transition-opacity">
          {formattedTime}
        </span>
      </div>
    </div>
  );
};
