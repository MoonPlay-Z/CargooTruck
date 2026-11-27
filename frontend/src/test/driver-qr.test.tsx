import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DriverQrCard } from "@/components/app/DriverQrCard";

afterEach(() => vi.unstubAllEnvs());

describe("DriverQrCard", () => {
  it("genera un QR con el enlace del viaje y avisa que localhost no sirve a un teléfono", async () => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", "");
    const { container } = render(<DriverQrCard tripId="t-1" />);
    await waitFor(() => expect(container.textContent).toContain("/app/viajes/t-1"));
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.textContent).toContain("no podrá abrirlo");
  });

  it("con una URL pública no muestra la advertencia", async () => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", "http://192.168.1.10:5173");
    const { container } = render(<DriverQrCard tripId="t-1" />);
    await waitFor(() => expect(container.textContent).toContain("192.168.1.10"));
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.textContent).not.toContain("no podrá abrirlo");
  });

  it("sin viaje activo apunta al modo ruta GPS", async () => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", "http://192.168.1.10:5173");
    const { container } = render(<DriverQrCard />);
    await waitFor(() => expect(container.textContent).toContain("/app/gps"));
  });

  it("en modo login apunta al inicio de sesión del chofer", async () => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", "http://192.168.1.10:5173");
    const { container } = render(<DriverQrCard mode="login" />);
    await waitFor(() => expect(container.textContent).toContain("/login?next=%2Fapp%2Fgps"));
    expect(container.querySelector("svg")).not.toBeNull();
  });
});
