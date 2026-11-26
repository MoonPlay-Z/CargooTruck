import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendApiError, backendRequest } from "@/lib/backend-api.server";

describe("backendRequest", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the configured server-side backend URL", async () => {
    vi.stubEnv("BACKEND_API_URL", "http://backend.test/");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(backendRequest("/health", { method: "GET" })).resolves.toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://backend.test/health",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("preserves the backend error code and trace ID", async () => {
    vi.stubEnv("BACKEND_API_URL", "http://backend.test");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: "DUPLICATE_BUSINESS_KEY",
            message: "El recurso ya existe",
            traceId: "trace-1",
            details: { entity: "User" },
          }),
          { status: 409 },
        ),
      ),
    );

    await expect(backendRequest("/iam-kyc/freelance", { method: "POST" })).rejects.toMatchObject({
      name: "BackendApiError",
      status: 409,
      code: "DUPLICATE_BUSINESS_KEY",
      traceId: "trace-1",
      details: { entity: "User" },
    });
  });

  it("fails explicitly when the backend URL is not configured", async () => {
    vi.stubEnv("BACKEND_API_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(backendRequest("/health")).rejects.toThrow("Falta configurar BACKEND_API_URL");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("exposes the typed backend error class", () => {
    const error = new BackendApiError(401, "HTTP_401", "Token ausente");

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("BackendApiError");
  });
});
