import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const NotificationPayloadValue = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const DriverNotificationItem = z.object({
  id: z.string(),
  driverId: z.string(),
  type: z.enum(["RETURN_EMPTY", "AVAILABLE_SHIPMENT"]),
  payload: z.record(z.string(), NotificationPayloadValue),
  isRead: z.boolean(),
  createdAt: z.string(),
});

export type DriverNotificationView = z.infer<typeof DriverNotificationItem>;

async function requireAccessToken(): Promise<string> {
  const { getCookie } = await import("@tanstack/react-start/server");
  const accessToken = getCookie("srv_access_token");
  if (!accessToken) throw new Error("Inicia sesión para consultar notificaciones.");
  return accessToken;
}

export const listDriverNotifications = createServerFn({ method: "GET" }).handler(async () => {
  const { backendGet } = await import("./backend-api.server");
  const token = await requireAccessToken();
  return z.array(DriverNotificationItem).parse(await backendGet("/driver/notifications", token));
});

export const markDriverNotificationRead = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    const { backendRequest } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const res = await backendRequest(
      `/driver/notifications/${encodeURIComponent(data.id)}/read`,
      { method: "PATCH" },
      token,
    );
    return z.object({ updated: z.boolean() }).parse(res);
  });

export const markAllDriverNotificationsRead = createServerFn({ method: "POST" }).handler(
  async () => {
    const { backendRequest } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const res = await backendRequest("/driver/notifications/read-all", { method: "PATCH" }, token);
    return z.object({ count: z.number() }).parse(res);
  },
);

export const completeDriverReturnAutonomous = createServerFn({ method: "POST" }).handler(
  async () => {
    const { backendPost } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const res = await backendPost("/driver/notifications/return-complete", {}, token);
    return z.object({ autonomous: z.boolean() }).parse(res);
  },
);
