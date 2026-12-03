import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormattedMessage } from "../components/chat/FormattedMessage";

describe("FormattedMessage", () => {
  it("renderiza párrafos, listas con viñetas, listas numeradas, negritas y código", () => {
    const content = [
      "Hola **Refugio** con `ARS`.",
      "",
      "- Primer punto con **énfasis**",
      "* Segundo punto con `USDT`",
      "• Tercer punto",
      "",
      "1. Paso uno",
      "2. Paso dos",
    ].join("\n");

    const { container } = render(<FormattedMessage content={content} />);

    expect(screen.getByText("Refugio").tagName).toBe("STRONG");
    expect(screen.getByText("ARS").tagName).toBe("CODE");
    expect(container.querySelectorAll("ul li")).toHaveLength(3);
    expect(container.querySelectorAll("ol li")).toHaveLength(2);
    expect(screen.getByText("Paso uno")).toBeInTheDocument();
    expect(screen.getByText("Paso dos")).toBeInTheDocument();
  });

  it("escapa cualquier etiqueta HTML o payload XSS mostrándolo como texto plano", () => {
    const xss = '<img src=x onerror=alert(1)> <script>window.__pwn=1</script>';
    const { container } = render(<FormattedMessage content={xss} />);

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText(xss)).toBeInTheDocument();
  });
});
