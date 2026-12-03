import { beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("../services/api");

const mockFirebaseAuth = vi.hoisted(() => ({
  currentUser: null as { getIdToken: ReturnType<typeof vi.fn> } | null,
}));

vi.mock("../services/firebase", () => ({
  auth: mockFirebaseAuth,
  googleProvider: {},
}));

import { ApiError, apiFetch } from "../services/api";

function makeResponse(
  body: string | null,
  init: {
    status?: number;
    headers?: Record<string, string>;
  } = {},
): Response {
  return new Response(body, {
    status: init.status ?? 200,
    headers: init.headers,
  });
}

describe("Cliente HTTP real (services/api.ts)", () => {
  beforeEach(() => {
    mockFirebaseAuth.currentUser = {
      getIdToken: vi.fn().mockResolvedValue("token-firebase-123"),
    };
  });

  it("rechaza endpoints sin barra inicial o protocol-relative (//)", async () => {
    await expect(apiFetch("wallet")).rejects.toThrow(
      "La ruta de la API debe comenzar con una sola /.",
    );
    await expect(apiFetch("//evil.example/wallet")).rejects.toThrow(
      "La ruta de la API debe comenzar con una sola /.",
    );
  });

  it("inyecta Bearer token y headers JSON cuando requiresAuth es true", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      makeResponse(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await apiFetch<{ ok: boolean }>("/wallet", {
      method: "POST",
      body: JSON.stringify({ amount: "10" }),
    });

    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url.endsWith("/wallet")).toBe(true);
    const headers = init.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer token-firebase-123");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("Accept")).toBe("application/json");
  });

  it("lanza ApiError 401 si requiresAuth es true y no hay sesión en Firebase", async () => {
    mockFirebaseAuth.currentUser = null;

    await expect(apiFetch("/wallet")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      message: "Tu sesión no está disponible. Iniciá sesión nuevamente.",
    });
  });

  it("permite endpoints públicos con requiresAuth: false sin sesión", async () => {
    mockFirebaseAuth.currentUser = null;
    const fetchMock = vi.fn().mockResolvedValue(
      makeResponse(JSON.stringify({ rates: [] }), {
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await apiFetch<{ rates: unknown[] }>("/rates", {
      requiresAuth: false,
    });

    expect(data).toEqual({ rates: [] });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Headers).get("Authorization")).toBeNull();
  });

  it("no sobreescribe Content-Type cuando el body es FormData", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      makeResponse(JSON.stringify({ uploaded: true }), {
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const formData = new FormData();
    formData.append("file", "demo");
    await apiFetch("/upload", { method: "POST", body: formData });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Headers).get("Content-Type")).toBeNull();
  });

  it("devuelve undefined en respuestas 204 No Content", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );

    const result = await apiFetch<void>("/session", { method: "DELETE" });
    expect(result).toBeUndefined();
  });

  it("lanza ApiError cuando el servidor devuelve JSON inválido", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeResponse("{malformado", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    await expect(apiFetch("/wallet")).rejects.toMatchObject({
      name: "ApiError",
      status: 200,
      message:
        "El servidor devolvió una respuesta que no pudimos interpretar.",
    });
  });

  it("resuelve mensajes de error por prioridad: details[0].message > error > message > fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          makeResponse(
            JSON.stringify({
              error: "Error general",
              details: [{ message: "Campo inválido específico" }],
            }),
            { status: 400, headers: { "content-type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          makeResponse(JSON.stringify({ error: "Saldo insuficiente" }), {
            status: 422,
            headers: { "content-type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          makeResponse(JSON.stringify({ message: "Recurso no encontrado" }), {
            status: 404,
            headers: { "content-type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(makeResponse("", { status: 500 })),
    );

    await expect(apiFetch("/a")).rejects.toMatchObject({
      status: 400,
      message: "Campo inválido específico",
    });
    await expect(apiFetch("/b")).rejects.toMatchObject({
      status: 422,
      message: "Saldo insuficiente",
    });
    await expect(apiFetch("/c")).rejects.toMatchObject({
      status: 404,
      message: "Recurso no encontrado",
    });
    await expect(apiFetch("/d")).rejects.toMatchObject({
      status: 500,
      message: "No pudimos completar la solicitud (HTTP 500).",
    });
  });

  it("extrae Retry-After numérico en HTTP 429 e ignora valores no numéricos", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          makeResponse(JSON.stringify({ error: "Demasiadas consultas" }), {
            status: 429,
            headers: {
              "content-type": "application/json",
              "retry-after": "45",
            },
          }),
        )
        .mockResolvedValueOnce(
          makeResponse(JSON.stringify({ error: "Límite alcanzado" }), {
            status: 429,
            headers: {
              "content-type": "application/json",
              "retry-after": "invalido",
            },
          }),
        ),
    );

    try {
      await apiFetch("/chat", { method: "POST" });
      throw new Error("Debió lanzar ApiError");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(429);
      expect((error as ApiError).retryAfter).toBe(45);
    }

    try {
      await apiFetch("/chat", { method: "POST" });
      throw new Error("Debió lanzar ApiError");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).retryAfter).toBeUndefined();
    }
  });
});
