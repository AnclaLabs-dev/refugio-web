import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProfilePage from "../pages/ProfilePage";
import { ApiError } from "../services/api";
import { getMe, updateUserAlias, updateUserName } from "../services/user";
import { makeBackendUser, TEST_USER_ID } from "./fixtures";
import { createDefaultAuthValue, mockUseAuth } from "./setup";

vi.mock("../services/user", () => ({
  getMe: vi.fn(),
  updateUserName: vi.fn(),
  updateUserAlias: vi.fn(),
}));

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={["/profile"]}>
      <Routes>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/login" element={<div>Pantalla Login</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Mi Perfil (ProfilePage)", () => {
  beforeEach(() => {
    vi.mocked(getMe).mockReset().mockResolvedValue(makeBackendUser());
    vi.mocked(updateUserName).mockReset();
    vi.mocked(updateUserAlias).mockReset();
  });

  it("carga datos del backend y limpia claves heredadas de localStorage", async () => {
    localStorage.setItem(`refugio_alias_${TEST_USER_ID}`, "viejo.alias");
    localStorage.setItem(
      `refugio_alias_updated_at_${TEST_USER_ID}`,
      "2026-01-01T00:00:00.000Z",
    );

    renderProfile();

    expect(await screen.findByText("usuario.refugio")).toBeInTheDocument();
    expect(localStorage.getItem(`refugio_alias_${TEST_USER_ID}`)).toBeNull();
    expect(
      localStorage.getItem(`refugio_alias_updated_at_${TEST_USER_ID}`),
    ).toBeNull();
  });

  it("edita el nombre del usuario actualizando PostgreSQL y AuthContext", async () => {
    const authValue = createDefaultAuthValue();
    mockUseAuth.mockReturnValue(authValue);
    vi.mocked(updateUserName).mockResolvedValueOnce(
      makeBackendUser({ name: "Gabriel Rey" }),
    );

    const user = userEvent.setup();
    renderProfile();
    await screen.findByText("usuario.refugio");

    await user.click(screen.getByRole("button", { name: "Editar nombre" }));
    const input = screen.getByLabelText(/^Nuevo nombre/);

    // Nombre vacío muestra error
    await user.clear(input);
    await user.type(input, "   ");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(
      screen.getByText("El nombre no puede estar vacío"),
    ).toBeInTheDocument();
    expect(updateUserName).not.toHaveBeenCalled();

    // Nombre válido guarda en backend y AuthContext
    await user.clear(input);
    await user.type(input, "Gabriel Rey");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(
      await screen.findByText(/¡Nombre actualizado correctamente!/),
    ).toBeInTheDocument();
    expect(updateUserName).toHaveBeenCalledWith("Gabriel Rey");
    expect(authValue.updateProfileName).toHaveBeenCalledWith("Gabriel Rey");
  });

  it("valida formato de alias, pide confirmación en modal y activa el cooldown de 24h al guardar", async () => {
    vi.mocked(updateUserAlias).mockResolvedValueOnce(
      makeBackendUser({
        alias: "nuevo.alias.2026",
        alias_updated_at: new Date().toISOString(),
      }),
    );

    const user = userEvent.setup();
    renderProfile();
    await screen.findByText("usuario.refugio");

    await user.click(screen.getByRole("button", { name: "Editar alias" }));
    const aliasInput = screen.getByLabelText(/^Nuevo alias/);

    // Mismo alias -> error
    await user.click(screen.getByRole("button", { name: "Guardar alias" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "El nuevo alias debe ser diferente al actual",
    );

    // Formato inválido -> error
    await user.clear(aliasInput);
    await user.type(aliasInput, "mal..alias");
    await user.click(screen.getByRole("button", { name: "Guardar alias" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /solo puede tener letras minúsculas/,
    );

    // Alias válido -> abre modal de confirmación
    await user.clear(aliasInput);
    await user.type(aliasInput, "NUEVO.ALIAS.2026");
    await user.click(screen.getByRole("button", { name: "Guardar alias" }));

    const dialog = screen.getByRole("dialog", {
      name: "¿Confirmar nuevo alias de billetera?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar y aplicar" }),
    );

    expect(updateUserAlias).toHaveBeenCalledWith("nuevo.alias.2026");
    expect(
      await screen.findByText(/¡Alias actualizado con éxito!/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar alias" })).toBeDisabled();
  });

  it("bloquea la edición de alias durante el cooldown de 24h y resincroniza ante 422 del backend", async () => {
    // 1. Usuario ya en cooldown (actualizado hace 2 horas)
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    vi.mocked(getMe).mockResolvedValueOnce(
      makeBackendUser({ alias_updated_at: twoHoursAgo }),
    );

    const first = renderProfile();
    await screen.findByText("usuario.refugio");
    expect(screen.getByRole("button", { name: "Editar alias" })).toBeDisabled();
    expect(screen.getByText(/1 cambio cada 24 hs/)).toBeInTheDocument();
    first.unmount();

    // 2. Backend rechaza con 422 -> re-consulta getMe() para sincronizar cooldown real
    vi.mocked(getMe)
      .mockResolvedValueOnce(makeBackendUser({ alias_updated_at: null }))
      .mockResolvedValueOnce(makeBackendUser({ alias_updated_at: twoHoursAgo }));
    vi.mocked(updateUserAlias).mockRejectedValueOnce(
      new ApiError("Solo podés cambiar el alias una vez cada 24 hs.", 422),
    );

    const user = userEvent.setup();
    renderProfile();
    await screen.findByText("usuario.refugio");

    await user.click(screen.getByRole("button", { name: "Editar alias" }));
    const aliasInput = screen.getByLabelText(/^Nuevo alias/);
    await user.clear(aliasInput);
    await user.type(aliasInput, "otro.alias");
    await user.click(screen.getByRole("button", { name: "Guardar alias" }));

    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar y aplicar" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Solo podés cambiar el alias una vez cada 24 hs.",
    );
    await waitFor(() => {
      expect(getMe).toHaveBeenCalledTimes(3);
    });
    expect(screen.getByRole("button", { name: "Editar alias" })).toBeDisabled();
  });

  it("deshabilita edición de alias si falla getMe y permite cerrar sesión", async () => {
    const authValue = createDefaultAuthValue();
    mockUseAuth.mockReturnValue(authValue);
    vi.mocked(getMe).mockRejectedValueOnce(new Error("API caída"));

    const user = userEvent.setup();
    renderProfile();

    expect(
      await screen.findByText(/No pudimos cargar todos tus datos/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar alias" })).toBeDisabled();

    await user.click(
      screen.getByRole("button", { name: "Cerrar sesión de mi cuenta" }),
    );
    expect(authValue.logout).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Pantalla Login")).toBeInTheDocument();
  });
});
