import type { HTMLAttributes } from "react";

export function Card({
  children,
  className = "",
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={[
        "min-w-0 rounded-2xl border border-line",
        "bg-surface p-5 text-ink shadow-xs sm:p-6",
        className,
      ].join(" ")}
    >
      {children}
    </div>
  );
}