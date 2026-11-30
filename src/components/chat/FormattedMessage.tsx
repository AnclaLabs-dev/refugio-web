import React from "react";

interface FormattedMessageProps {
  content: string;
}

/**
 * Renderiza texto estructurado (párrafos, negritas y listas) de forma segura y liviana.
 */
export const FormattedMessage: React.FC<FormattedMessageProps> = ({ content }) => {
  const paragraphs = content.split(/\n\s*\n/);

  return (
    <div className="space-y-2.5">
      {paragraphs.map((paragraph, pIdx) => {
        const lines = paragraph.split("\n").map((l) => l.trim()).filter(Boolean);

        // Verifica si el bloque es una lista con viñetas
        const isBulletList = lines.length > 0 && lines.every((line) => /^[-*•]\s+/.test(line));
        if (isBulletList) {
          return (
            <ul key={pIdx} className="list-disc pl-4 space-y-1">
              {lines.map((line, lIdx) => {
                const itemText = line.replace(/^[-*•]\s+/, "");
                return <li key={lIdx}>{renderInline(itemText)}</li>;
              })}
            </ul>
          );
        }

        // Verifica si el bloque es una lista numerada
        const isNumberedList = lines.length > 0 && lines.every((line) => /^\d+\.\s+/.test(line));
        if (isNumberedList) {
          return (
            <ol key={pIdx} className="list-decimal pl-4 space-y-1">
              {lines.map((line, lIdx) => {
                const itemText = line.replace(/^\d+\.\s+/, "");
                return <li key={lIdx}>{renderInline(itemText)}</li>;
              })}
            </ol>
          );
        }

        // Párrafo normal con posibles saltos de línea suaves
        return (
          <p key={pIdx} className="leading-relaxed">
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {renderInline(line)}
                {lIdx < lines.length - 1 && <br />}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};

/**
 * Parsea formato en línea: **negrita** y `código`.
 */
function renderInline(text: string): React.ReactNode[] {
  // Regex para capturar **negrita** o `codigo`
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={index}
          className="rounded bg-surface/70 px-1 py-0.5 font-mono text-[0.85em] text-ink border border-line/40"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}
