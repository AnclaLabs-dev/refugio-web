import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("../context/AuthContext");

const firebaseMocks = vi.hoisted(() => {
  let authCallback: ((user: unknown) => void) | null = null;
  const mockAuth = { currentUser: null as unknown };

  return {
    mockAuth,
    mockGoogleProvider: { providerId: "google.com" },
    setAuthCallback: (cb: ((user: unknown) => void) | null) => {
      authCallback = cb;
    },
    triggerAuthState: (user: unknown) => {
      mockAuth.currentUser = user;
      authCallback?.(user);
    },
    onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: unknown) => void) => {
      authCallback = cb;
      return vi.fn();
    }),
    signInWithEmailAndPassword: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
    updateProfile: vi.fn(),
    signOut: vi.fn(),
    signInWithPopup: vi.fn(),
    linkWithCredential: vi.fn(),
    credentialFromError: vi.fn(),
  };
});

vi.mock("../services/firebase", () => ({
  auth: firebaseMocks.mockAuth,
  googleProvider: firebaseMocks.mockGoogleProvider,
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: firebaseMocks.onAuthStateChanged,
  signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
  createUserWithEmailAndPassword: firebaseMocks.createUserWithEmailAndPassword,
  updateProfile: firebaseMocks.updateProfile,
  signOut: firebaseMocks.signOut,
  signInWithPopup: firebaseMocks.signInWithPopup,
  linkWithCredential: firebaseMocks.linkWithCredential,
  GoogleAuthProvider: {
    credentialFromError: firebaseMocks.credentialFromError,
  },
}));

import { AuthProvider, useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";

function makeFirebaseUser(overrides: Partial<{ uid: string; email: string; displayName: string }> = {}) {
  return {
    uid: "fb-uid-1",
    email: "ana@example.com",
    displayName: "Ana Firebase",
    getIdToken: vi.fn().mockResolvedValue("id-token-abc"),
    ...overrides,
  };
}

function AuthConsumer() {
  const auth = useAuth();

  return (
    <div>
      <p data-testid="loading">{String(auth.loading)}</p>
      <p data-testid="user-name">{auth.user?.displayName ?? "none"}</p>
      <p data-testid="pending-email">{auth.pendingEmail ?? "none"}</p>
      <button type="button" onClick={() => void auth.login("ana@example.com", "Secret123")}>
        DoLogin
      </button>
      <button
        type="button"
        onClick={() => void auth.register("nuevo@example.com", "Secret123", "Nuevo Usuario")}
      >
        DoRegister
      </button>
      <button
        type="button"
        onClick={() => {
          void auth.loginWithGoogle().catch(() => {});
        }}
      >
        DoGoogle
      </button>
      <button
        type="button"
        onClick={() => void auth.linkPendingGoogleAccount("Secret123")}
      >
        DoLink
      </button>
      <button type="button" onClick={() => void auth.updateProfileName("Nombre Editado")}>
        DoRename
      </button>
      <button type="button" onClick={() => void auth.logout()}>
        DoLogout
      </button>
    </div>
  );
}

describe("AuthContext real", () => {
  beforeEach(() => {
    firebaseMocks.mockAuth.currentUser = null;
    firebaseMocks.setAuthCallback(null);
    firebaseMocks.onAuthStateChanged.mockClear();
    firebaseMocks.signInWithEmailAndPassword.mockReset();
    firebaseMocks.createUserWithEmailAndPassword.mockReset();
    firebaseMocks.updateProfile.mockReset().mockResolvedValue(undefined);
    firebaseMocks.signOut.mockReset().mockResolvedValue(undefined);
    firebaseMocks.signInWithPopup.mockReset();
    firebaseMocks.linkWithCredential.mockReset().mockResolvedValue(undefined);
    firebaseMocks.credentialFromError.mockReset();
    vi.mocked(apiFetch).mockReset();
  });

  it("lanza error si useAuth se usa fuera de AuthProvider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<AuthConsumer />)).toThrow(
      "useAuth debe ser utilizado dentro de un AuthProvider",
    );
    spy.mockRestore();
  });

  it("sincroniza con /auth/sync en onAuthStateChanged y prioriza el nombre de PostgreSQL", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      user: { name: "Ana Postgres" },
    });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>,
    );

    expect(screen.getByTestId("loading")).toHaveTextContent("true");

    act(() => {
      firebaseMocks.triggerAuthState(makeFirebaseUser());
    });

    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    await waitFor(() => {
      expect(screen.getByTestId("user-name")).toHaveTextContent("Ana Postgres");
    });

    expect(apiFetch).toHaveBeenCalledWith(
      "/auth/sync",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer id-token-abc" },
      }),
    );
  });

  it("register ejecuta createUser -> updateProfile -> /auth/sync -> signOut sin race condition", async () => {
    const user = userEvent.setup();
    const createdUser = makeFirebaseUser({
      uid: "fb-new",
      email: "nuevo@example.com",
      displayName: "",
    });

    firebaseMocks.createUserWithEmailAndPassword.mockImplementationOnce(async () => {
      // Simula que Firebase dispara onAuthStateChanged durante el registro
      firebaseMocks.triggerAuthState(createdUser);
      return { user: createdUser };
    });

    vi.mocked(apiFetch).mockResolvedValueOnce({
      user: { name: "Nuevo Usuario" },
    });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>,
    );

    act(() => {
      firebaseMocks.triggerAuthState(null);
    });

    await user.click(screen.getByRole("button", { name: "DoRegister" }));

    await waitFor(() => {
      expect(firebaseMocks.signOut).toHaveBeenCalledTimes(1);
    });

    expect(firebaseMocks.updateProfile).toHaveBeenCalledWith(createdUser, {
      displayName: "Nuevo Usuario",
    });
    // Solo debe haber sincronizado una vez (no dos por onAuthStateChanged)
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("user-name")).toHaveTextContent("none");
  });

  it("maneja Account Linking con Google cuando el correo ya existe con contraseña", async () => {
    const user = userEvent.setup();
    const pendingCred = { providerId: "google.com", signInMethod: "google.com" };
    const linkedUser = makeFirebaseUser({ displayName: "Ana Vinculada" });

    firebaseMocks.signInWithPopup.mockRejectedValueOnce({
      code: "auth/account-exists-with-different-credential",
      customData: { email: "ana@example.com" },
    });
    firebaseMocks.credentialFromError.mockReturnValueOnce(pendingCred);
    firebaseMocks.signInWithEmailAndPassword.mockResolvedValueOnce({
      user: linkedUser,
    });
    vi.mocked(apiFetch).mockResolvedValueOnce({
      user: { name: "Ana Vinculada" },
    });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>,
    );

    act(() => {
      firebaseMocks.triggerAuthState(null);
    });

    await user.click(screen.getByRole("button", { name: "DoGoogle" }));

    expect(await screen.findByTestId("pending-email")).toHaveTextContent(
      "ana@example.com",
    );

    await user.click(screen.getByRole("button", { name: "DoLink" }));

    await waitFor(() => {
      expect(firebaseMocks.linkWithCredential).toHaveBeenCalledWith(
        linkedUser,
        pendingCred,
      );
    });
    expect(screen.getByTestId("pending-email")).toHaveTextContent("none");
    expect(screen.getByTestId("user-name")).toHaveTextContent("Ana Vinculada");
  });

  it("actualiza el nombre local y en Firebase con updateProfileName y cierra sesión con logout", async () => {
    const user = userEvent.setup();
    const fbUser = makeFirebaseUser();
    vi.mocked(apiFetch).mockResolvedValueOnce({ user: { name: "Ana" } });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>,
    );

    act(() => {
      firebaseMocks.triggerAuthState(fbUser);
    });

    await waitFor(() => {
      expect(screen.getByTestId("user-name")).toHaveTextContent("Ana");
    });

    await user.click(screen.getByRole("button", { name: "DoRename" }));
    await waitFor(() => {
      expect(screen.getByTestId("user-name")).toHaveTextContent("Nombre Editado");
    });
    expect(firebaseMocks.updateProfile).toHaveBeenCalledWith(fbUser, {
      displayName: "Nombre Editado",
    });

    await user.click(screen.getByRole("button", { name: "DoLogout" }));
    expect(firebaseMocks.signOut).toHaveBeenCalledTimes(1);
  });
});
