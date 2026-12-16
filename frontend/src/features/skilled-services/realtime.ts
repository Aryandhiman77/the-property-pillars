"use client";
import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { serviceSocketPath } from "@the-property-pillar/contracts";
import type { AuthSession } from "@/features/auth/types";
import {acquireServiceLocation,type GpsPolicy} from "./gps";
let shared:
  | {
      session: AuthSession;
      socket: Socket;
      references: number;
      timer?: ReturnType<typeof setTimeout>;
    }
  | undefined;
export const serviceRefreshEvent = "tpp:skilled-service-refresh";
export const notificationRefreshEvent = "tpp:notification-refresh";
function acquire(session: AuthSession) {
  if (!shared || (session.sessionId ? shared.session.sessionId!==session.sessionId : shared.session!==session)) {
    shared?.socket.disconnect();
    const localDev =
      process.env.NODE_ENV === "development" &&
      ["localhost", "127.0.0.1"].includes(window.location.hostname);
    const base = (
      process.env.NEXT_PUBLIC_WS_URL?.trim() ||
      (localDev
        ? window.location.protocol +
          "//" +
          window.location.hostname +
          ":" +
          (process.env.NEXT_PUBLIC_SERVICE_WS_PORT || "4000")
        : "")
    ).replace(/\/$/, "");
    const socket = io(base + "/services", {
      path: serviceSocketPath,
      transports: ["websocket"],
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      autoConnect: false,
    });
    shared = { session, socket, references: 0 };
    socket.on("connect", () => {
      window.dispatchEvent(new Event(serviceRefreshEvent));
      window.dispatchEvent(new Event(notificationRefreshEvent));
    });
    socket.onAny((event: string, payload: unknown) => {
      if (event === "notification:new")
        window.dispatchEvent(new Event(notificationRefreshEvent));
      if (
        event.startsWith("service:") &&
        !event.includes(":location:") &&
        !event.includes(":eta:")
      )
        window.dispatchEvent(
          new CustomEvent(serviceRefreshEvent, { detail: payload }),
        );
    });
    socket.connect();
  }
  const entry = shared;
  clearTimeout(entry.timer);
  entry.references++;
  return entry;
}
export function useServiceSocket(session: AuthSession | null | undefined) {
  const [socket, setSocket] = useState<Socket | null>(null),
    [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!session) {
      setSocket(null);
      setConnected(false);
      return;
    }
    const entry = acquire(session),
      update = () => setConnected(entry.socket.connected);
    setSocket(entry.socket);
    update();
    entry.socket.on("connect", update);
    entry.socket.on("disconnect", update);
    entry.socket.on("connect_error", update);
    return () => {
      entry.socket.off("connect", update);
      entry.socket.off("disconnect", update);
      entry.socket.off("connect_error", update);
      entry.references--;
      if (!entry.references)
        entry.timer = setTimeout(() => {
          entry.socket.disconnect();
          if (shared === entry) shared = undefined;
        }, 300);
    };
  }, [session]);
  return { socket, connected };
}
export function ServiceRealtimeBridge({ session }: { session: AuthSession }) {
  useServiceSocket(session);
  return null;
}
export function currentFix(policy:GpsPolicy={},signal?:AbortSignal) {
  return acquireServiceLocation(policy,signal);
}
