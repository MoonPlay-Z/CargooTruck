interface BackendErrorBody {
  readonly code?: string;
  readonly message?: string;
  readonly traceId?: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export class BackendApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly traceId?: string,
    public readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = "BackendApiError";
  }
}

function backendBaseUrl(): string {
  const configured = process.env["BACKEND_API_URL"]?.trim();
  if (!configured) {
    throw new Error("Falta configurar BACKEND_API_URL en el servidor del frontend.");
  }
  return configured.replace(/\/+$/, "");
}

export async function backendRequest(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<unknown> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(`${backendBaseUrl()}${path}`, { ...init, headers });
  const responseText = await response.text();
  let payload: unknown = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText) as unknown;
    } catch {
      throw new Error(`El backend devolvió una respuesta no JSON (HTTP ${response.status}).`);
    }
  }

  if (!response.ok) {
    const body: BackendErrorBody = isRecord(payload)
      ? {
          ...(typeof payload["code"] === "string" ? { code: payload["code"] } : {}),
          ...(typeof payload["message"] === "string" ? { message: payload["message"] } : {}),
          ...(typeof payload["traceId"] === "string" ? { traceId: payload["traceId"] } : {}),
          ...(isRecord(payload["details"]) ? { details: payload["details"] } : {}),
        }
      : {};
    throw new BackendApiError(
      response.status,
      body.code ?? `HTTP_${response.status}`,
      body.message ?? `La solicitud al backend falló (HTTP ${response.status}).`,
      body.traceId,
      body.details,
    );
  }

  return payload;
}

export function backendPost(
  path: string,
  body?: Readonly<Record<string, unknown>>,
  accessToken?: string,
): Promise<unknown> {
  return backendRequest(
    path,
    body === undefined ? { method: "POST" } : { method: "POST", body: JSON.stringify(body) },
    accessToken,
  );
}

export function backendGet(path: string, accessToken?: string): Promise<unknown> {
  return backendRequest(path, { method: "GET" }, accessToken);
}
