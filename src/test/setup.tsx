import "@testing-library/jest-dom/vitest";

import type { ReactNode } from "react";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

export interface MockAuthValue {
  user: {
    uid: string;
    displayName: string | null;
    email: string | null;
  } | null;
  firebaseUser: {
    uid: string;
    displayName: string | null;
    email: string | null;
    metadata: {
      creationTime: string;
    };
    getIdToken: ReturnType<typeof vi.fn>;
  } | null;
  loading: boolean;
  login: ReturnType<typeof vi.fn>;
  loginWithGoogle: ReturnType<typeof vi.fn>;
  register: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
  updateProfileName: ReturnType<typeof vi.fn>;
  pendingEmail: string | null;
  pendingGoogleCredential: unknown;
  linkPendingGoogleAccount: ReturnType<typeof vi.fn>;
  clearPendingGoogleLinking: ReturnType<typeof vi.fn>;
}

export function createDefaultAuthValue(): MockAuthValue {
  return {
    user: {
      uid: "test-user",
      displayName: "Usuario de prueba",
      email: "test@example.com",
    },
    firebaseUser: {
      uid: "test-user",
      displayName: "Usuario de prueba",
      email: "test@example.com",
      metadata: {
        creationTime: "2026-01-15T12:00:00.000Z",
      },
      getIdToken: vi.fn().mockResolvedValue("mock-firebase-token"),
    },
    loading: false,
    login: vi.fn().mockResolvedValue(undefined),
    loginWithGoogle: vi.fn().mockResolvedValue(undefined),
    register: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    updateProfileName: vi.fn().mockResolvedValue(undefined),
    pendingEmail: null as string | null,
    pendingGoogleCredential: null,
    linkPendingGoogleAccount: vi.fn().mockResolvedValue(undefined),
    clearPendingGoogleLinking: vi.fn(),
  };
}

export const mockUseAuth = vi.fn(createDefaultAuthValue);

vi.mock("../context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../components/layout/AppLayout", () => ({
  AppLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

vi.mock("../services/api", () => {
  class ApiError extends Error {
    readonly status: number;
    readonly retryAfter?: number;

    constructor(
      message: string,
      status: number,
      retryAfter?: number,
    ) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.retryAfter = retryAfter;
    }
  }

  return {
    ApiError,
    apiFetch: vi.fn(() =>
      Promise.reject(
        new Error(
          "Solicitud inesperada: los tests deben simular los servicios.",
        ),
      ),
    ),
  };
});

Object.defineProperty(window, "matchMedia", {
  configurable: true,
  writable: true,
  value: vi.fn((query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  })),
});

Object.defineProperty(
  HTMLElement.prototype,
  "scrollIntoView",
  {
    configurable: true,
    writable: true,
    value: vi.fn(),
  },
);

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  mockUseAuth.mockImplementation(createDefaultAuthValue);

  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.reject(
        new Error("Los tests no permiten solicitudes reales."),
      ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});