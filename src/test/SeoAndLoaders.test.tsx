import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { useDocumentTitle } from "../hooks/useDocumentTitle";
import LandingPage from "../pages/LandingPage";
import { getRates } from "../services/rates";

vi.mock("../services/rates", () => ({
  getRates: vi.fn(),
  getRateHistory: vi.fn(),
}));

function TestSeoPage() {
  useDocumentTitle(
    "Mi Billetera | Refugio",
    "Descripción específica del dashboard de Refugio.",
  );
  return <div>Contenido</div>;
}

describe("SEO dinámico y loaders de carga", () => {
  it("actualiza título, meta description, Open Graph y canonical dinámicamente", () => {
    render(<TestSeoPage />);

    expect(document.title).toBe("Mi Billetera | Refugio");
    expect(
      document.head
        .querySelector('meta[name="description"]')
        ?.getAttribute("content"),
    ).toBe("Descripción específica del dashboard de Refugio.");
    expect(
      document.head
        .querySelector('meta[property="og:title"]')
        ?.getAttribute("content"),
    ).toBe("Mi Billetera | Refugio");
    expect(
      document.head
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("href"),
    ).toBe(`${window.location.origin}${window.location.pathname}`);
  });

  it("muestra skeletons estructurales de cotizaciones en la Landing mientras carga", () => {
    vi.mocked(getRates).mockReturnValue(new Promise(() => {}));

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("status", { name: "Consultando cotizaciones" }),
    ).toBeInTheDocument();
  });
});
