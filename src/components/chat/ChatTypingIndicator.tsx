import React from "react";

export const ChatTypingIndicator: React.FC = () => {
  return (
    <div className="flex items-start gap-3 animate-fade-in">
      <div
        className="size-8 rounded-full bg-brand text-on-brand flex items-center justify-center shrink-0 shadow-xs select-none border border-white/20"
        aria-hidden="true"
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
      <div className="rounded-2xl rounded-tl-xs bg-surface-soft border border-line/40 px-4 py-3 max-w-[85%] text-xs sm:text-sm text-muted flex items-center gap-2">
        <span className="font-medium text-ink">Asistente Refugio está escribiendo</span>
        <div className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-brand animate-bounce [animation-delay:-0.3s]"></span>
          <span className="size-1.5 rounded-full bg-brand animate-bounce [animation-delay:-0.15s]"></span>
          <span className="size-1.5 rounded-full bg-brand animate-bounce"></span>
        </div>
      </div>
    </div>
  );
};
