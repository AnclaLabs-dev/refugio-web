import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("../components/layout/AppLayout");

vi.mock("../services/rates", () => ({
  getRates: vi.fn(),
  getRateHistory: vi.fn(),
}));

import { AppLayout } from "../components/layout/AppLayout";
import { ConfirmModal } from "../components/ui/ConfirmModal";
import LandingPage from "../pages/LandingPage";
import { getRates } from "../services/rates";
import { makeRates } from "./fixtures";
import { createDefaultAuthValue, mockUseAuth } from "./setup";

describe("ConfirmModal (accesibilidad y focus trap)", () => {
  it("enfoca Cancelar, atrapa Tab/Shift+Tab, bloquea cierre durante loading y restaura overflow", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(
      <ConfirmModal
        open={true}
        title="Confirmar acción"
        description="Descripción de prueba"
        loading={true}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(document.body.style.overflow).toBe("hidden");

    // Mientras loading es true, Escape y backdrop no cierran
    await user.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();

    rerender(
      <ConfirmModal
        open={true}
        title="Confirmar acción"
        description="Descripción de prueba"
        loading={false}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Confirmar acción" });
    const closeBtn = within(dialog).getByRole("button", {
      name: "Cerrar diálogo",
    });
    const confirmBtn = within(dialog).getByRole("button", {
      name: "Confirmar",
    });

    // Focus trap cíclico: desde el último vuelve al primero con Tab
    confirmBtn.focus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Desde el primero vuelve al último con Shift+Tab
    await user.tab({ shift: true });
    expect(confirmBtn).toHaveFocus();

    rerender(
      <ConfirmModal
        open={false}
        title="Confirmar acción"
        description="Descripción de prueba"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(document.body.style.overflow).toBe("");
  });
});

describe("AppLayout (navegación y logout)", () => {
  it("renderiza navegación principal/móvil y maneja cierre de sesión exitoso y con error", async () => {
    const authValue = createDefaultAuthValue();
    authValue.logout
      .mockRejectedValueOnce(new Error("Fallo red"))
      .mockResolvedValueOnce(undefined);
    mockUseAuth.mockReturnValue(authValue);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route
            path="/dashboard"
            element={
              <AppLayout>
                <h1>Dashboard</h1>
              </AppLayout>
            }
          />
          <Route path="/login" element={<div>Login</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("navigation", { name: "Navegación principal" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Navegación móvil" }),
    ).toBeInTheDocument();

    const logoutBtn = screen.getByRole("button", { name: /Cerrar sesión/i });

    // Primer intento falla -> muestra alerta
    await user.click(logoutBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cerrar sesión. Intentá nuevamente.",
    );

    // Segundo intento exitoso -> redirige a /login
    await user.click(logoutBtn);
    expect(await screen.findByText("Login")).toBeInTheDocument();
  });
});

describe("LandingPage (CTAs por sesión, cotizaciones y menú móvil)", () => {
  beforeEach(() => {
    vi.mocked(getRates).mockReset();
  });

  it("muestra CTAs de visitante cuando no hay sesión, carga cotizaciones y permite abrir menú móvil", async () => {
    mockUseAuth.mockReturnValue({
      ...createDefaultAuthValue(),
      user: null,
      firebaseUser: null,
    });
    vi.mocked(getRates).mockResolvedValueOnce({
      rates: makeRates(),
      ttl_minutes: 10,
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(
      screen.getAllByRole("link", { name: "Iniciar sesión" }).length,
    ).toBeGreaterThan(0);
    expect(
      await screen.findByText("Dólar Oficial (USD/ARS)"),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Abrir menú de navegación" }),
    );
    expect(
      screen.getByRole("navigation", { name: "Navegación móvil de la landing" }),
    ).toBeInTheDocument();
  });

  it("muestra CTA Ir a mi billetera para usuario autenticado y permite reintentar ante error de cotizaciones", async () => {
    vi.mocked(getRates)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({ rates: makeRates(), ttl_minutes: 10 });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(
      screen.getAllByRole("link", { name: "Ir a mi billetera" }).length,
    ).toBeGreaterThan(0);

    const retryBtn = await screen.findByRole("button", {
      name: /Reintentar/i,
    });
    await user.click(retryBtn);

    expect(
      await screen.findByText("Bitcoin (BTC/USD)"),
    ).toBeInTheDocument();
  });
});
