import { createClient } from "redis";
import { env } from "../config/env.js";
import { ApiError } from "../utils/api-error.js";
let connection: ReturnType<typeof createClient> | undefined;
let connecting: Promise<unknown> | undefined;
function waitUntilReady(client: ReturnType<typeof createClient>) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      client.off("ready", ready);
      client.off("error", failed);
      client.off("end", ended);
      if (error) reject(error); else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(new Error("Tracking cache connection failed"));
    const ended = () => finish(new Error("Tracking cache connection closed"));
    const timer = setTimeout(failed, 5000);
    timer.unref();
    client.once("ready", ready);
    client.once("error", failed);
    client.once("end", ended);
    if (client.isReady) ready();
  });
}
export async function serviceRedis() {
  if (!env.REDIS_URL)
    throw new ApiError(
      503,
      "TRACKING_UNAVAILABLE",
      "Live tracking is not configured. Your enquiry remains available.",
    );
  if (!connection) {
    connection = createClient({
      url: env.REDIS_URL,
      socket: {
        connectTimeout: 3000,
        reconnectStrategy: (retries) =>
          retries > 5 ? false : Math.min(retries * 500, 3000),
      },
      disableOfflineQueue: true,
    });
    connection.on("error", () => {});
  }
  if (!connection.isReady) {
    // isOpen is already true during the initial handshake/reconnect. Every
    // caller must await readiness rather than failing while another connects.
    if (!connecting) {
      const client = connection;
      const pending: Promise<unknown> = (client.isOpen ? waitUntilReady(client) : client.connect()).finally(() => {
        if (connecting === pending) connecting = undefined;
      });
      connecting = pending;
    }
    try {
      await connecting;
    } catch {
      throw new ApiError(
        503,
        "TRACKING_UNAVAILABLE",
        "Live tracking is temporarily unavailable.",
      );
    }
  }
  if (!connection.isReady)
    throw new ApiError(
      503,
      "TRACKING_UNAVAILABLE",
      "Live tracking is reconnecting.",
    );
  return connection;
}
export const pointKey = (id: string) => "tpp:skilled:point:" + id;
export const routeKey = (id: string) => "tpp:skilled:route:" + id;
export async function clearLocation(id: string) {
  try {
    const redis = await serviceRedis();
    await redis.del([
      pointKey(id),
      routeKey(id),
      "tpp:skilled:route-lock:" + id,
      "tpp:skilled:route-unavailable:" + id,
      "tpp:skilled:heartbeat:" + id,
    ]);
  } catch {
    /* Database fencing still prevents stale data from being returned. */
  }
}
type Dispatch = (
  room: string,
  event: string,
  payload: Record<string, unknown>,
) => void;
let dispatch: Dispatch = () => {};
export function setServiceDispatch(handler: Dispatch) {
  dispatch = handler;
}
export const serviceDispatch = (
  room: string,
  event: string,
  payload: Record<string, unknown>,
) => dispatch(room, event, payload);
export async function serviceRate(key: string, limit: number, seconds: number) {
  const redis = await serviceRedis();
  const count = Number(
    await redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      { keys: ["tpp:skilled:limit:" + key], arguments: [String(seconds)] },
    ),
  );
  if (count > limit)
    throw new ApiError(
      429,
      "SERVICE_RATE_LIMIT",
      "Too many updates. Please wait briefly.",
    );
}
export async function closeServiceRedis() {
  const client = connection;
  connection = undefined;
  connecting = undefined;
  if (!client?.isOpen) return;
  // QUIT cannot complete while the configured server is offline/reconnecting.
  if (!client.isReady) { client.destroy(); return; }
  await client.quit();
}
