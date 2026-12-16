"use client";
import { useEffect, useRef } from "react";
import type { Socket } from "socket.io-client";
import type { SkilledService } from "@the-property-pillar/contracts";
import { apiRequest, ApiClientError } from "@/lib/api/client";
import { runLocationStream, type LocationStreamState } from "./location-stream";
import { locationTestingEnabled } from "./location-testing";

export function WorkerPublisher({
  service,
  socket,
  publisherKey,
  onPaused,
  onMessage,
  onState,
  testLocation,
}: {
  service: SkilledService;
  socket: Socket | null;
  publisherKey: string | null;
  onPaused: () => void;
  onMessage: (message: string) => void;
  onState?: (state: LocationStreamState) => void;
  testLocation?: { latitude: number; longitude: number };
}) {
  const callbacks = useRef({ onPaused, onMessage, onState });
  callbacks.current = { onPaused, onMessage, onState };
  const trackingId = service.tracking?.id,
    trackingVersion = service.tracking?.version,
    enabled = service.tracking?.status === "ACTIVE",
    testLatitude = testLocation?.latitude,
    testLongitude = testLocation?.longitude;
  useEffect(() => {
    if (!enabled || !publisherKey || !trackingId || !trackingVersion || !socket)
      return;
    let active = true,
      release: undefined | (() => void),
      permission: PermissionStatus | undefined;
    let stream:
      | Pick<
          ReturnType<typeof runLocationStream>,
          "refresh" | "permission" | "stop"
        >
      | undefined;
    const controller = new AbortController();
    const credentials = {
      serviceId: service.id,
      trackingId,
      trackingVersion,
      publisherKey,
    };
    const report = (state: LocationStreamState) => {
      if (!active) return;
      callbacks.current.onState?.(state);
      callbacks.current.onMessage(
        state.phase === "live"
          ? "Location updates automatically."
          : state.phase === "permission"
            ? "Allow location in browser settings. Updates restart automatically when access returns."
            : state.phase === "reconnecting"
              ? "Reconnecting automatically…"
              : "Finding your location…",
      );
    };
    const begin = () => {
      if (
        active &&
        testLatitude != null &&
        testLongitude != null &&
        locationTestingEnabled
      ) {
        let sending = false,
          sequence = 0;
        const publishTest = async () => {
          if (!active || sending) return;
          sending = true;
          sequence = Math.max(sequence + 1, Date.now() * 1000);
          try {
            await apiRequest(
              "/skilled-worker-services/" +
                service.id +
                "/tracking/test-location",
              {
                method: "POST",
                body: {
                  trackingId,
                  trackingVersion,
                  publisherKey,
                  latitude: testLatitude,
                  longitude: testLongitude,
                  sequence,
                },
                signal: AbortSignal.timeout(5000),
              },
            );
            if (active) {
              callbacks.current.onState?.({
                phase: "live",
                updatedAt: Date.now(),
              });
              callbacks.current.onMessage("Manual test location is updating.");
            }
          } catch (error) {
            if (active) {
              report({ phase: "reconnecting" });
              if (
                error instanceof ApiClientError &&
                [401, 403].includes(error.status)
              )
                callbacks.current.onPaused();
            }
          } finally {
            sending = false;
          }
        };
        const timer = setInterval(() => void publishTest(), 2000);
        stream = {
          refresh: () => void publishTest(),
          permission: () => {},
          stop: () => clearInterval(timer),
        };
        report({ phase: "locating" });
        void publishTest();
        return;
      }
      if (!active || !navigator.geolocation) return;
      stream = runLocationStream({
        geo: navigator.geolocation,
        report,
        interval: 2000,
        send: async (fix) => {
          if (!active) return;
          if (socket.connected) {
            try {
              const reply = await new Promise<{
                ok: boolean;
                error?: { code: string; message: string };
              }>((resolve, reject) =>
                socket.timeout(3500).volatile.emit(
                  "service:location:update",
                  { ...credentials, fix },
                  (
                    error: Error | null,
                    value: {
                      ok: boolean;
                      error?: { code: string; message: string };
                    },
                  ) => (error ? reject(error) : resolve(value)),
                ),
              );
              if (reply.ok || reply.error?.code === "GPS_REPLAY") return;
              if (reply.error?.code === "TRACKING_REVOKED") {
                callbacks.current.onPaused();
                throw new Error("Publisher changed");
              }
            } catch {
              /* Authenticated HTTP keeps delivery moving through socket recovery. */
            }
          }
          try {
            await apiRequest(
              "/skilled-worker-services/" + service.id + "/tracking/location",
              {
                method: "POST",
                body: { trackingId, trackingVersion, publisherKey, fix },
                signal: AbortSignal.timeout(5000),
              },
            );
          } catch (error) {
            if (error instanceof ApiClientError && error.code === "GPS_REPLAY")
              return;
            if (
              error instanceof ApiClientError &&
              [401, 403].includes(error.status)
            )
              callbacks.current.onPaused();
            throw error;
          }
        },
      });
      void navigator.permissions
        ?.query({ name: "geolocation" })
        .then((value) => {
          if (!active) return;
          permission = value;
          stream?.permission(value.state);
          value.onchange = () => stream?.permission(value.state);
        })
        .catch(() => {});
    };
    // One publisher per browser session across tabs; another tab can take over
    // automatically when the publishing tab closes or navigates away.
    if (navigator.locks) {
      void navigator.locks
        .request(
          "tpp-worker-publisher-" + service.id,
          { signal: controller.signal },
          async () => {
            if (!active) return;
            begin();
            await new Promise<void>((resolve) => {
              release = resolve;
            });
          },
        )
        .catch(() => {});
    } else begin();
    const recovery = setInterval(() => {
      if (permission) stream?.permission(permission.state);
    }, 10000);
    const refresh = () => stream?.refresh();
    const visible = () => {
      if (!document.hidden) refresh();
    };
    socket.on("connect", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      clearInterval(recovery);
      stream?.stop();
      if (permission) permission.onchange = null;
      controller.abort();
      release?.();
      socket.off("connect", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [
    enabled,
    publisherKey,
    trackingId,
    trackingVersion,
    socket,
    service.id,
    testLatitude,
    testLongitude,
  ]);
  return null;
}
