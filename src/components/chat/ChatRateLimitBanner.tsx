import React from "react";

interface ChatRateLimitBannerProps {
  secondsRemaining: number;
}

export const ChatRateLimitBanner: React.FC<ChatRateLimitBannerProps> = ({
  secondsRemaining,
}) => {
  if (secondsRemaining <= 0) return null;

  return (
    <div
      role="alert"
      className="rounded-xl border border-warning/40 bg-warning-surface p-3 text-xs sm:text-sm text-warning flex items-center gap-2.5 transition-all animate-fade-in"
    >
      <svg
        className="size-5 shrink-0 text-warning"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth={2}
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
      <div className="flex-1">
        <span className="font-semibold">Límite de mensajes alcanzado (10 msg/min):</span>{" "}
        Podrás volver a enviar mensajes en{" "}
        <span className="font-bold underline decoration-warning/50">
          {secondsRemaining} {secondsRemaining === 1 ? "segundo" : "segundos"}
        </span>
        .
      </div>
    </div>
  );
};
