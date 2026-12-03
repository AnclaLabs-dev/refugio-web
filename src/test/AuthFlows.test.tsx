import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendPasswordResetEmailMock = vi.hoisted(() => vi.fn());

vi.mock("firebase/auth", () => ({
  sendPasswordResetEmail: sendPasswordResetEmailMock,
}));

vi.mock("../services/firebase", () => ({
  auth: {},
  googleProvider: {},
}));

import { ProtectedRoute } from "../components/layout/ProtectedRoute";
import LoginPage from "../pages/LoginPage";
import RegisterPage from "../pages/RegisterPage";
import { createDefaultAuthValue, mockUseAuth } from "./setup";

function LocationDisplay() {
  const loc = useLocation();
  return (
    <div data-testid="location">
      {loc.pathname}
      {loc.state ? `|${JSON.stringify(loc.state)}` : ""}
    </div>
  );
}

describe("ProtectedRoute", () => {
  it("muestra el skeleton de carga mientras loading es true", () => {
    mockUseAuth.mockReturnValue({
      ...createDefaultAuthValue(),
      user: null,
      firebaseUser: null,
      loading: true,
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <ProtectedRoute>
          <div>Contenido privado</div>
        </ProtectedRoute>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("status", { name: "Cargando sesión" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Contenido privado")).not.toBeInTheDocument();
  });

  it("redirige a /login guardando la ruta original en state.from cuando no hay usuario", () => {
    mockUseAuth.mockReturnValue({
      ...createDefaultAuthValue(),
      user: null,
      firebaseUser: null,
      loading: false,
    });

    render(
      <MemoryRouter initialEntries={["/transfer"]}>
        <Routes>
          <Route
            path="/transfer"
            element={
              <ProtectedRoute>
                <div>Contenido privado</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<LocationDisplay />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("location").textContent).toContain("/login");
    expect(screen.getByTestId("location").textContent).toContain("/transfer");
  });

  it("renderiza el contenido cuando el usuario está autenticado", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <ProtectedRoute>
          <div>Contenido privado</div>
        </ProtectedRoute>
      </MemoryRouter>,
    );

    expect(screen.getByText("Contenido privado")).toBeInTheDocument();
  });
});

describe("LoginPage", () => {
  beforeEach(() => {
    sendPasswordResetEmailMock.mockReset().mockResolvedValue(undefined);
  });

  it("valida correo y contraseña vacíos e inválidos antes de invocar login", async () => {
    const authValue = createDefaultAuthValue();
    mockUseAuth.mockReturnValue(authValue);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole("button", { name: "Ingresar a mi cuenta" }),
    );

    expect(
      screen.getByText("Ingresá tu correo electrónico."),
    ).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu contraseña.")).toBeInTheDocument();
    expect(authValue.login).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/^Correo electrónico/), "correo-malo");
    await user.click(
      screen.getByRole("button", { name: "Ingresar a mi cuenta" }),
    );
    expect(
      screen.getByText("Ingresá un correo electrónico válido."),
    ).toBeInTheDocument();
  });

  it("prellena email/mensaje desde registro y redirige a state.from tras login exitoso", async () => {
    const authValue = createDefaultAuthValue();
    mockUseAuth.mockReturnValue(authValue);
    const user = userEvent.setup();

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/login",
            state: {
              from: { pathname: "/transfer" },
              registeredEmail: "ana@example.com",
              successMessage: "Cuenta creada correctamente.",
            },
          },
        ]}
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/transfer" element={<div>Pantalla Transfer</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Cuenta creada correctamente.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Correo electrónico/)).toHaveValue(
      "ana@example.com",
    );

    await user.type(screen.getByLabelText(/^Contraseña/), "Pass1234");
    await user.click(
      screen.getByRole("button", { name: "Ingresar a mi cuenta" }),
    );

    expect(authValue.login).toHaveBeenCalledWith("ana@example.com", "Pass1234");
    expect(await screen.findByText("Pantalla Transfer")).toBeInTheDocument();
  });

  it("muestra error mapeado de Firebase y abre modal de vinculación con Google", async () => {
    const authValue = createDefaultAuthValue();
    authValue.login.mockRejectedValueOnce({ code: "auth/invalid-credential" });
    authValue.loginWithGoogle.mockRejectedValueOnce({
      code: "auth/account-exists-with-different-credential",
    });
    authValue.pendingEmail = "ana@example.com";
    mockUseAuth.mockReturnValue(authValue);

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/^Correo electrónico/), "ana@example.com");
    await user.type(screen.getByLabelText(/^Contraseña/), "wrong");
    await user.click(
      screen.getByRole("button", { name: "Ingresar a mi cuenta" }),
    );

    expect(
      await screen.findByText("Correo o contraseña incorrectos."),
    ).toBeInTheDocument();

    // Google account linking
    await user.click(
      screen.getByRole("button", { name: /Continuar con Google/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: "Vincular con tu cuenta",
    });
    await user.type(
      within(dialog).getByLabelText(/^Contraseña de tu cuenta/),
      "Pass1234",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Vincular y acceder" }),
    );

    expect(authValue.linkPendingGoogleAccount).toHaveBeenCalledWith("Pass1234");
    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
  });

  it("envía correo de recuperación de contraseña desde el modal", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole("button", { name: "¿Olvidaste tu contraseña?" }),
    );

    const dialog = screen.getByRole("dialog", { name: "Recuperar contraseña" });
    await user.type(
      within(dialog).getByLabelText(/^Correo electrónico/),
      "ana@example.com",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Enviar enlace" }),
    );

    await waitFor(() => {
      expect(sendPasswordResetEmailMock).toHaveBeenCalledWith(
        expect.anything(),
        "ana@example.com",
      );
    });
    expect(
      await within(dialog).findByText(/Te enviamos un enlace a tu correo/),
    ).toBeInTheDocument();
  });
});

describe("RegisterPage", () => {
  it("valida todos los campos, muestra fortaleza y bloquea envío sin aceptar términos", async () => {
    const authValue = createDefaultAuthValue();
    mockUseAuth.mockReturnValue(authValue);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <RegisterPage />
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole("button", { name: "Crear cuenta gratis" }),
    );

    expect(
      screen.getByText("El nombre y apellido es obligatorio."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("El correo electrónico es obligatorio."),
    ).toBeInTheDocument();
    expect(screen.getByText("La contraseña es obligatoria.")).toBeInTheDocument();
    expect(
      screen.getByText("Debés aceptar los términos para continuar."),
    ).toBeInTheDocument();
    expect(authValue.register).not.toHaveBeenCalled();

    // Contraseña débil -> fuerte
    const passInput = screen.getByLabelText(/^Contraseña/);
    await user.type(passInput, "abc");
    expect(screen.getByText("Seguridad: Débil")).toBeInTheDocument();

    await user.clear(passInput);
    await user.type(passInput, "Segura123!");
    expect(screen.getByText("Seguridad: Fuerte")).toBeInTheDocument();
  });

  it("registra correctamente y redirige a /login con correo y mensaje de éxito", async () => {
    const authValue = createDefaultAuthValue();
    mockUseAuth.mockReturnValue(authValue);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LocationDisplay />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/^Nombre completo/), "Sofía Pérez");
    await user.type(
      screen.getByLabelText(/^Correo electrónico/),
      "sofia@example.com",
    );
    await user.type(screen.getByLabelText(/^Contraseña/), "Segura123");
    await user.type(screen.getByLabelText(/^Confirmar contraseña/), "Segura123");
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: "Crear cuenta gratis" }),
    );

    await waitFor(() => {
      expect(authValue.register).toHaveBeenCalledWith(
        "sofia@example.com",
        "Segura123",
        "Sofía Pérez",
      );
    });

    expect(await screen.findByTestId("location")).toHaveTextContent("/login");
    expect(screen.getByTestId("location")).toHaveTextContent(
      "sofia@example.com",
    );
  });
});
