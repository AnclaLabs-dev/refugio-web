import React from "react";

interface FormattedMessageProps {
  content: string;
}

/**
 * Renderiza párrafos, saltos de línea, negritas y listas.
 * El contenido se muestra como texto, sin insertar HTML.
 */
export const FormattedMessage: React.FC<
  FormattedMessageProps
> = ({ content }) => {
  const normalizedContent = content.replace(/\r\n?/g, "\n");

  const paragraphs = normalizedContent
    .split(/\n[ \t]*\n/)
    .filter((paragraph) => paragraph.trim().length > 0);

  return (
    <div className="space-y-2.5">
      {paragraphs.map((paragraph, paragraphIndex) => {
        const lines = paragraph
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);

        const isBulletList =
          lines.length > 0 &&
          lines.every((line) => /^[-*•]\s+/.test(line));

        if (isBulletList) {
          return (
            <ul
              key={paragraphIndex}
              className="list-disc space-y-1 pl-4"
            >
              {lines.map((line, lineIndex) => {
                const itemText = line.replace(/^[-*•]\s+/, "");

                return (
                  <li key={lineIndex}>
                    {renderInline(itemText)}
                  </li>
                );
              })}
            </ul>
          );
        }

        const isNumberedList =
          lines.length > 0 &&
          lines.every((line) => /^\d+\.\s+/.test(line));

        if (isNumberedList) {
          return (
            <ol
              key={paragraphIndex}
              className="list-decimal space-y-1 pl-4"
            >
              {lines.map((line, lineIndex) => {
                const itemText = line.replace(/^\d+\.\s+/, "");

                return (
                  <li key={lineIndex}>
                    {renderInline(itemText)}
                  </li>
                );
              })}
            </ol>
          );
        }

        return (
          <p
            key={paragraphIndex}
            className="leading-relaxed whitespace-pre-line"
          >
            {renderInline(lines.join("\n"))}
          </p>
        );
      })}
    </div>
  );
};

/**
 * Interpreta **negrita** y `código` dentro del texto.
 */
function renderInline(text: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong
          key={index}
          className="font-semibold text-ink"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={index}
          className="rounded border border-line/40 bg-surface/70 px-1 py-0.5 font-mono text-[0.85em] text-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return part;
  });
}