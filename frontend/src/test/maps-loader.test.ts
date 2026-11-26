import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "clave-de-prueba";

function injectedScript(): HTMLScriptElement | null {
  return document.querySelector<HTMLScriptElement>("script[data-srv-google-maps]");
}

describe("maps-loader", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("VITE_GOOGLE_MAPS_BROWSER_KEY", KEY);
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY", "");
    document.head.innerHTML = "";
    delete window.google;
    delete window.__initSrvMap;
    delete window.gm_authFailure;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllTimers();
  });

  it("no inyecta el script cuando falta la clave y explica cómo configurarla", async () => {
    vi.stubEnv("VITE_GOOGLE_MAPS_BROWSER_KEY", "");
    const { loadMaps } = await import("@/components/app/maps-loader");
    await expect(loadMaps()).rejects.toThrow(/VITE_GOOGLE_MAPS_BROWSER_KEY/);
    expect(injectedScript()).toBeNull();
  });

  it("prefiere la clave propia sobre la del conector de Lovable", async () => {
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY", "clave-lovable");
    const { loadMaps } = await import("@/components/app/maps-loader");
    const pending = loadMaps();
    expect(injectedScript()?.src).toContain(`key=${KEY}`);
    window.__initSrvMap?.();
    await expect(pending).resolves.toBeUndefined();
  });

  it("resuelve cuando el SDK llama al callback", async () => {
    const { loadMaps } = await import("@/components/app/maps-loader");
    const pending = loadMaps();
    window.__initSrvMap?.();
    await expect(pending).resolves.toBeUndefined();
  });

  it("detecta gm_authFailure y explica qué referente autorizar", async () => {
    const { loadMaps } = await import("@/components/app/maps-loader");
    const pending = loadMaps();
    window.gm_authFailure?.();
    await expect(pending).rejects.toThrow(/RefererNotAllowedMapError/);
    expect(injectedScript()).toBeNull();
  });

  it("avisa a los suscriptores si el rechazo llega DESPUÉS de cargar el SDK", async () => {
    const { loadMaps, onMapsAuthFailure } = await import("@/components/app/maps-loader");
    const listener = vi.fn();
    onMapsAuthFailure(listener);
    const pending = loadMaps();
    window.__initSrvMap?.();
    await pending;
    window.gm_authFailure?.();
    expect(listener).toHaveBeenCalledWith(expect.stringContaining("RefererNotAllowedMapError"));
  });

  it("falla con un mensaje claro si el script no se descarga", async () => {
    const { loadMaps } = await import("@/components/app/maps-loader");
    const pending = loadMaps();
    injectedScript()?.onerror?.(new Event("error"));
    await expect(pending).rejects.toThrow(/No se pudo descargar/);
  });

  it("en localhost omite la clave del conector y explica el fallback a OSM", async () => {
    vi.stubEnv("VITE_GOOGLE_MAPS_BROWSER_KEY", "");
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY", "AIza-conector");
    const { loadMaps } = await import("@/components/app/maps-loader");
    expect(window.location.hostname).toBe("localhost");
    await expect(loadMaps()).rejects.toThrow(/OpenStreetMap/);
    expect(injectedScript()).toBeNull();
  });

  it("resetMaps permite reintentar tras un fallo de red", async () => {
    const { loadMaps, resetMaps } = await import("@/components/app/maps-loader");
    const first = loadMaps();
    injectedScript()?.onerror?.(new Event("error"));
    await expect(first).rejects.toThrow();
    resetMaps();
    const second = loadMaps();
    expect(injectedScript()).not.toBeNull();
    window.__initSrvMap?.();
    await expect(second).resolves.toBeUndefined();
  });
});
