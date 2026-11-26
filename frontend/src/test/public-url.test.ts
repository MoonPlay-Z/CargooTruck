import { afterEach, describe, expect, it, vi } from "vitest";
import { driverPath, driverUrl, isLoopbackUrl, publicAppUrl } from "@/lib/public-url";

afterEach(() => vi.unstubAllEnvs());

describe("public-url", () => {
  it("usa la URL configurada y le quita la barra final", () => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", "http://192.168.1.10:5173/");
    expect(publicAppUrl()).toBe("http://192.168.1.10:5173");
  });

  it("sin configuración cae al origen actual", () => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", "");
    expect(publicAppUrl()).toBe(window.location.origin);
  });

  it("construye el enlace del viaje y escapa el identificador", () => {
    expect(driverPath("t-1")).toBe("/app/viajes/t-1");
    expect(driverPath("a/b")).toBe("/app/viajes/a%2Fb");
    expect(driverPath()).toBe("/app/gps");
    expect(driverUrl("http://10.0.0.5:5173", "t-1")).toBe("http://10.0.0.5:5173/app/viajes/t-1");
  });

  it("detecta localhost, pero no una IP de LAN ni un dominio público", () => {
    expect(isLoopbackUrl("http://localhost:5173/app/viajes/t-1")).toBe(true);
    expect(isLoopbackUrl("http://127.0.0.1:5173/x")).toBe(true);
    expect(isLoopbackUrl("http://192.168.1.10:5173/x")).toBe(false);
    expect(isLoopbackUrl("https://cargootruck.lovable.app/app")).toBe(false);
  });
});
