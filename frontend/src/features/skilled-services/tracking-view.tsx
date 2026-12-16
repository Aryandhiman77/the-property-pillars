"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type {
  ServiceTrackingSnapshot,
  SkilledService,
  ServicePoint,
} from "@the-property-pillar/contracts";
import { apiRequest, ApiClientError } from "@/lib/api/client";
import { ServiceMap } from "./service-map";
import css from "./services.module.css";
export function useServiceTracking(
  {
    service,
    socket,
    workerView = false,
    enabled = true,
  }: {
    service: SkilledService;
    socket: Socket | null;
    workerView?: boolean;
    enabled?: boolean;
  },
  pollInterval = 5000,
) {
  const [snapshot, setSnapshot] = useState<ServiceTrackingSnapshot>(),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now()),
    clockOffset = useRef(0),
    limits = useRef({ staleMs: 30000, offlineMs: 90000, locationTtl: 120 }),
    state = useRef({
      version: 0,
      sequence: 0,
      calculatedAt: 0,
      serverTimestamp: 0,
    });
  useEffect(() => {
    void apiRequest<{
      staleMs: number;
      offlineMs: number;
      locationTtl: number;
    }>("/skilled-worker-services/capabilities")
      .then((value) => {
        limits.current = value;
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    const timer = setInterval(
      () => setNow(Date.now() + clockOffset.current),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!enabled) {
      setSnapshot(undefined);
      setError("");
      return;
    }
    let active = true,
      ready = false,
      syncTurn = 0,
      syncing = false,
      queued = false,
      subscribed = false,
      lastSyncAt = 0;
    state.current = {
      version: service.version,
      sequence: 0,
      calculatedAt: 0,
      serverTimestamp: 0,
    };
    // A normal service update (for example releasing the arrival OTP) does
    // not revoke location access. Keep the current pin during reconciliation.
    setSnapshot((current) =>
      current?.serviceId === service.id &&
      ["ACCEPTED", "EN_ROUTE", "ARRIVED"].includes(service.status) &&
      service.tracking?.status === "ACTIVE"
        ? current
        : undefined,
    );
    const buffered: { event: string; payload: Record<string, unknown> }[] = [];
    function accept(value: ServiceTrackingSnapshot) {
      if (
        !active ||
        value.version < state.current.version ||
        (value.version === state.current.version &&
          (value.serverTimestamp < state.current.serverTimestamp ||
            (value.point && value.point.sequence < state.current.sequence)))
      )
        return;
      clockOffset.current = value.serverTimestamp - Date.now();
      setNow(value.serverTimestamp);
      state.current = {
        version: value.version,
        sequence: value.point?.sequence ?? 0,
        calculatedAt: value.route?.calculatedAt ?? 0,
        serverTimestamp: value.serverTimestamp,
      };
      setSnapshot(value);
      setError("");
    }
    async function sync() {
      if (!active) return;
      if (syncing) {
        queued = true;
        return;
      }
      syncing = true;
      const turn = ++syncTurn;
      ready = false;
      try {
        const data = await apiRequest<ServiceTrackingSnapshot>(
          "/skilled-worker-services/" +
            service.id +
            (workerView ? "/navigation" : "/tracking"),
        );
        if (!active || turn !== syncTurn) return;
        accept(data);
        lastSyncAt = Date.now();
        if (socket?.connected && !subscribed) {
          subscribed = true;
          socket.emit(
            "service:subscribe",
            { serviceId: service.id },
            (reply: { ok?: boolean; data?: ServiceTrackingSnapshot }) => {
              if (!reply?.ok) subscribed = false;
              if (
                active &&
                turn === syncTurn &&
                !workerView &&
                reply?.ok &&
                reply.data?.trackingStatus
              )
                accept(reply.data);
            },
          );
        }
        ready = true;
        for (const event of buffered.splice(0))
          apply(event.event, event.payload);
      } catch (e) {
        if (active && turn === syncTurn) {
          setError(
            e instanceof Error ? e.message : "Live tracking unavailable.",
          );
          // A temporary transport failure must not erase a still-valid route
          // or position. The existing TTL still expires it; authorization
          // failures immediately clear private tracking information.
          if (e instanceof ApiClientError && [401, 403, 404].includes(e.status))
            setSnapshot(undefined);
        }
      } finally {
        syncing = false;
        if (queued && active) {
          queued = false;
          void sync();
        }
      }
    }
    function apply(event: string, payload: Record<string, unknown>) {
      if (!active || payload.serviceId !== service.id) return;
      if (!ready) {
        if (buffered.length < 50) buffered.push({ event, payload });
        return;
      }
      const version = Number(payload.version);
      if (version < state.current.version) return;
      if (version > state.current.version) {
        void sync();
        return;
      }
      if (event === "service:location:updated") {
        const point = payload.point as ServicePoint;
        if (
          !point ||
          point.sequence <= state.current.sequence ||
          Number(payload.serverTimestamp) < state.current.serverTimestamp
        )
          return;
        state.current.sequence = point.sequence;
        state.current.serverTimestamp = Number(payload.serverTimestamp);
        clockOffset.current = state.current.serverTimestamp - Date.now();
        setSnapshot((current) =>
          current
            ? {
                ...current,
                point,
                selectedOrigin: undefined,
                trackingStatus: "LIVE",
                serverTimestamp: Number(payload.serverTimestamp),
              }
            : current,
        );
      }
      if (event === "service:eta:updated") {
        if (payload.routingStatus === "UNAVAILABLE") {
          if (Number(payload.serverTimestamp) < state.current.calculatedAt)
            return;
          state.current.calculatedAt = Number(payload.serverTimestamp);
          state.current.serverTimestamp = Math.max(
            state.current.serverTimestamp,
            Number(payload.serverTimestamp),
          );
          setSnapshot((current) =>
            current
              ? {
                  ...current,
                  route: undefined,
                  routingStatus: "UNAVAILABLE",
                  routingReason:
                    payload.routingReason === "NO_ROUTE"
                      ? "NO_ROUTE"
                      : "UNAVAILABLE",
                }
              : current,
          );
          return;
        }
        const route = payload.route as NonNullable<
          ServiceTrackingSnapshot["route"]
        >;
        if (!route || route.calculatedAt <= state.current.calculatedAt) return;
        state.current.calculatedAt = route.calculatedAt;
        state.current.serverTimestamp = Math.max(
          state.current.serverTimestamp,
          Number(payload.serverTimestamp),
        );
        setSnapshot((current) =>
          current
            ? {
                ...current,
                route,
                routingStatus: "AVAILABLE",
                routingReason: undefined,
                lastSuccessfulRouteAt: route.calculatedAt,
                serverTimestamp: Number(payload.serverTimestamp),
              }
            : current,
        );
      }
    }
    const location = (payload: Record<string, unknown>) =>
        apply("service:location:updated", payload),
      eta = (payload: Record<string, unknown>) =>
        apply("service:eta:updated", payload);
    const revoked = (payload: Record<string, unknown>) => {
      if (
        !active ||
        payload.serviceId !== service.id ||
        Number(payload.version) < state.current.version
      )
        return;
      state.current.version = Number(payload.version);
      state.current.serverTimestamp = Math.max(
        state.current.serverTimestamp,
        Number(payload.serverTimestamp),
      );
      setSnapshot(undefined);
      subscribed = false;
      void sync();
    };
    const reconnect = () => {
      subscribed = false;
      void sync();
    };
    const revocationEvents = [
      "service:request:cancelled",
      "service:request:completed",
      "service:tracking:paused",
      "service:tracking:offline",
      "service:tracking:resumed",
    ];
    for (const event of revocationEvents) socket?.on(event, revoked);
    const completionReady = (payload: Record<string, unknown>) => {
      if (payload.serviceId === service.id) void sync();
    };
    socket?.on("service:completion-code:ready", completionReady);
    socket?.on("connect", reconnect);
    socket?.on("service:location:updated", location);
    socket?.on("service:eta:updated", eta);
    void sync();
    const timer = setInterval(() => {
      if (
        !syncing &&
        (!socket?.connected || workerView || Date.now() - lastSyncAt >= 30000)
      )
        void sync();
    }, pollInterval);
    return () => {
      active = false;
      clearInterval(timer);
      for (const event of revocationEvents) socket?.off(event, revoked);
      socket?.off("service:completion-code:ready", completionReady);
      socket?.off("connect", reconnect);
      socket?.off("service:location:updated", location);
      socket?.off("service:eta:updated", eta);
      socket?.emit("service:unsubscribe", { serviceId: service.id });
    };
  }, [
    service.id,
    service.version,
    service.status,
    service.tracking?.status,
    socket,
    workerView,
    pollInterval,
    enabled,
  ]);
  const point = snapshot?.point,
    age = point ? Math.max(0, now - point.receivedAt) : Infinity,
    status =
      snapshot?.trackingStatus === "LIVE"
        ? age > limits.current.offlineMs
          ? "OFFLINE"
          : age > limits.current.staleMs
            ? "STALE"
            : "LIVE"
        : (snapshot?.trackingStatus ?? "OFFLINE"),
    visible = point && age < limits.current.locationTtl * 1000,
    route =
      !["STOPPED", "PAUSED"].includes(status) &&
      snapshot?.route &&
      now - snapshot.route.calculatedAt < limits.current.locationTtl * 1000
        ? snapshot.route
        : undefined;
  const stationary = point?.speed === 0 && point.accuracy <= 30;
  const remaining = route
    ? snapshot?.selectedOrigin ||
      stationary ||
      point?.speed == null ||
      status !== "LIVE"
      ? route.etaSeconds
      : Math.max(0, Math.ceil((route.estimatedArrivalAt - now) / 1000))
    : null;
  const latitude = service.destination?.latitude,
    longitude = service.destination?.longitude;
  const destination = useMemo(
    () =>
      latitude != null && longitude != null
        ? { latitude, longitude }
        : undefined,
    [latitude, longitude],
  );
  return {
    snapshot,
    point,
    status,
    route,
    remaining,
    stationary,
    visible,
    destination,
    error,
    now,
  };
}
export function CustomerTracking({
  service,
  socket,
  workerView = false,
}: {
  service: SkilledService;
  socket: Socket | null;
  workerView?: boolean;
}) {
  const { snapshot, point, status, route, visible, destination, error } =
    useServiceTracking({ service, socket, workerView });
  const saved = snapshot?.selectedOrigin ?? snapshot?.startingOrigin;
  return (
    <section className={css.panel} aria-label="Live service tracking">
      <div className={css.actions}>
        <h2>{workerView ? "Your route to the customer" : "Worker location"}</h2>
        <span className={css.badge} data-status={status}>
          {point?.source === "TEST"
            ? "Test location"
            : status === "LIVE"
              ? "Live location"
              : saved && !point
                ? "Saved starting location"
                : status === "STALE"
                  ? "Last received location"
                  : status}
        </span>
      </div>
      {route && (
        <p>Road distance: {(route.distanceMeters / 1000).toFixed(1)} km</p>
      )}
      {saved && !point && (
        <p className={css.small}>
          Showing the saved starting pin until live location updates begin.
        </p>
      )}
      <ServiceMap
        point={visible ? point : saved}
        destination={destination}
        geometry={route?.geometry}
        arrivalRadiusMeters={
          snapshot?.arrivalRadiusMeters ?? service.arrival?.radiusMeters
        }
        workerPhoto={service.worker.photo}
        customerPhoto={service.requester.photo}
      />
      {visible && point && (
        <p className={css.small}>
          Last received{" "}
          {new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }).format(point.receivedAt)}{" "}
          {point.source === "TEST"
            ? " · Manually entered test coordinates"
            : ` · GPS accuracy ±${Math.round(point.accuracy)} m`}
        </p>
      )}
      {error && (
        <p className={css.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function ServiceArrivalSummary({
  service,
  socket,
  workerView = false,
}: {
  service: SkilledService;
  socket: Socket | null;
  workerView?: boolean;
}) {
  const { point, status, route, visible, snapshot } = useServiceTracking(
    { service, socket, workerView },
    15000,
  );
  const saved = snapshot?.selectedOrigin ?? snapshot?.startingOrigin;
  return (
    <div className={css.notice}>
      <strong>
        {point?.source === "TEST"
          ? "Test location"
          : status === "LIVE"
            ? "Live tracking"
            : saved && !point
              ? "Saved starting location"
              : status === "STALE"
                ? "Last received location"
                : status === "PAUSED"
                  ? "Sharing paused"
                  : "Waiting for live location"}
      </strong>
      {route && <p>{(route.distanceMeters / 1000).toFixed(1)} km by road</p>}
      {visible && point && (
        <p className={css.small}>
          Last update{" "}
          {new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
          }).format(point.receivedAt)}
        </p>
      )}
    </div>
  );
}
