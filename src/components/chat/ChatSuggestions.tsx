import React from "react";

interface ChatSuggestionsProps {
  suggestions: string[];
  onSelect: (suggestion: string) => void;
  disabled?: boolean;
}

export const ChatSuggestions: React.FC<ChatSuggestionsProps> = ({
  suggestions,
  onSelect,
  disabled = false,
}) => {
  if (!suggestions || suggestions.length === 0) return null;

  return (
    <div className="space-y-2 pt-2 border-t border-line/60">
      <span className="text-[11px] font-semibold text-muted uppercase tracking-wider block">
        Sugerencias contextuales:
      </span>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((suggestion, index) => (
          <button
            key={`${index}-${suggestion}`}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(suggestion)}
            className="rounded-lg bg-surface-soft px-3 py-1.5 text-xs text-ink font-medium border border-line hover:border-brand hover:text-brand transition-colors disabled:opacity-50 disabled:pointer-events-none text-left"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
};
