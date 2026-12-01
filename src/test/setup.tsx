import "@testing-library/jest-dom/vitest";

import type { ReactNode } from "react";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      uid: "test-user",
      displayName: "Usuario de prueba",
      email: "test@example.com",
    },
    loading: false,
  }),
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