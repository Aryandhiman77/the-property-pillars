"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SkilledService } from "@the-property-pillar/contracts";
import type { AuthSession } from "@/features/auth/types";
import { apiRequest, ApiClientError } from "@/lib/api/client";
import { serviceRefreshEvent, useServiceSocket } from "./realtime";
import { WorkerPublisher } from "./worker-publisher";
import type { LocationStreamState } from "./location-stream";
import { locationTestingEnabled } from "./location-testing";

type RecordValue = {
  userId: string;
  sessionId: string;
  serviceId: string;
  key: string;
  version?: number;
  pending?: boolean;
};
type Authority = { service: SkilledService; key: string; sessionId: string };
export type TestLocation = {
  serviceId: string;
  latitude: number;
  longitude: number;
};
type Sharing = {
  serviceId?: string;
  message: string;
  state: LocationStreamState;
  restoring: boolean;
  begin: (service: SkilledService) => Promise<SkilledService | undefined>;
  start: (service: SkilledService, key: string) => void;
  stop: () => void;
  testLocation?: TestLocation;
  setTestLocation: (value: TestLocation | undefined) => void;
};
const Context = createContext<Sharing | null>(null);
const storagePrefix = "tpp-live-service-v3:";
function readRecord(
  session: AuthSession | null | undefined,
): RecordValue | undefined {
  if (!session?.sessionId || !session.userId) return;
  try {
    const value = JSON.parse(
      localStorage.getItem(storagePrefix + session.sessionId) || "null",
    );
    if (
      value?.sessionId === session.sessionId &&
      value.userId === session.userId &&
      typeof value.serviceId === "string" &&
      typeof value.key === "string" &&
      /^[0-9a-f-]{36}$/i.test(value.key)
    )
      return value;
  } catch {}
}
function writeRecord(record: RecordValue) {
  try {
    localStorage.setItem(
      storagePrefix + record.sessionId,
      JSON.stringify(record),
    );
  } catch {}
}
function clearRecord(sessionId: string | undefined) {
  if (sessionId)
    try {
      localStorage.removeItem(storagePrefix + sessionId);
    } catch {}
}
export function WorkerTrackingProvider({
  session,
  sessionState,
  children,
}: {
  session: AuthSession | null | undefined;
  sessionState?: string;
  children: ReactNode;
}) {
  const [authority, setAuthority] = useState<Authority>(),
    [message, setMessage] = useState(""),
    [state, setState] = useState<LocationStreamState>({ phase: "locating" }),
    [restoring, setRestoring] = useState(false);
  const [testLocation, setTestLocation] = useState<TestLocation>();
  const owner = useRef(session);
  owner.current = session;
  const previousOwner = useRef<string | undefined>(undefined),
    turn = useRef(0),
    loading = useRef(false),
    authorityRef = useRef(authority);
  authorityRef.current = authority;
  const current =
    authority?.sessionId === session?.sessionId &&
    session?.role === "BLUE_COLLAR_WORKER"
      ? authority
      : undefined;
  const { socket } = useServiceSocket(current ? session : null);
  const stop = useCallback(() => {
    clearRecord(owner.current?.sessionId);
    setAuthority(undefined);
    setMessage("");
    setTestLocation(undefined);
  }, []);
  const install = useCallback((service: SkilledService, key: string) => {
    const account = owner.current;
    if (
      account?.role !== "BLUE_COLLAR_WORKER" ||
      !account.sessionId ||
      !account.userId
    )
      return;
    writeRecord({
      userId: account.userId,
      sessionId: account.sessionId,
      serviceId: service.id,
      key,
      version: service.tracking?.version,
    });
    setAuthority((old) =>
      old?.key === key &&
      old.sessionId === account.sessionId &&
      old.service.tracking?.version === service.tracking?.version &&
      old.service.status === service.status
        ? old
        : { service, key, sessionId: account.sessionId! },
    );
  }, []);
  const recover = useCallback(
    async (reconnectPublisher = false) => {
      const account = owner.current;
      if (
        account?.role !== "BLUE_COLLAR_WORKER" ||
        !account.sessionId ||
        !account.userId ||
        loading.current
      )
        return;
      loading.current = true;
      const generation = turn.current;
      setRestoring(true);
      try {
        let record = readRecord(account);
        if (record && reconnectPublisher) {
          record = { ...record, key: crypto.randomUUID(), version: undefined };
          writeRecord(record);
        }
        let service = record
          ? await apiRequest<SkilledService>(
              "/skilled-worker-services/" + record.serviceId,
            )
          : (
              await apiRequest<{ service: SkilledService | null }>(
                "/skilled-worker-services/active-publisher",
              )
            ).service;
        if (
          generation !== turn.current ||
          owner.current?.sessionId !== account.sessionId
        )
          return;
        if (
          !service ||
          !["ACCEPTED", "EN_ROUTE", "ARRIVED"].includes(service.status) ||
          service.mode !== "INSTANT"
        ) {
          stop();
          return;
        }
        if (record?.pending && !service.tracking?.startedAt) {
          service = await apiRequest<SkilledService>(
            "/skilled-worker-services/" + service.id + "/start",
            {
              method: "POST",
              body: {
                consent: true,
                publisherKey: record.key,
                transportMode: "DRIVE",
              },
            },
          );
        } else if (!service.tracking?.canReconnect) {
          stop();
          return;
        }
        if (
          !record ||
          record.version !== service.tracking?.version ||
          service.tracking?.status !== "ACTIVE" ||
          service.tracking.source !== "GPS"
        ) {
          const key = record?.key ?? crypto.randomUUID();
          record = {
            userId: account.userId,
            sessionId: account.sessionId,
            serviceId: service.id,
            key,
          };
          writeRecord(record);
          service = await apiRequest<SkilledService>(
            "/skilled-worker-services/" + service.id + "/tracking/connect",
            {
              method: "POST",
              body: {
                consent: true,
                publisherKey: key,
                transportMode: "DRIVE",
              },
            },
          );
        }
        if (
          generation === turn.current &&
          owner.current?.sessionId === account.sessionId
        )
          install(service, record.key);
      } catch (error) {
        if (
          generation === turn.current &&
          owner.current?.sessionId === account.sessionId
        ) {
          if (
            error instanceof ApiClientError &&
            [401, 403, 404].includes(error.status)
          )
            stop();
          else setMessage("Reconnecting automatically…");
        }
      } finally {
        loading.current = false;
        if (owner.current?.sessionId === account.sessionId) setRestoring(false);
      }
    },
    [install, stop],
  );
  const begin = useCallback(
    async (service: SkilledService) => {
      const account = owner.current;
      if (
        account?.role !== "BLUE_COLLAR_WORKER" ||
        !account.sessionId ||
        !account.userId
      )
        throw new Error("Refresh your account before starting this service.");
      ++turn.current;
      setState({ phase: "locating" });
      setMessage("Starting your service…");
      const key =
        readRecord(account)?.serviceId === service.id
          ? readRecord(account)!.key
          : crypto.randomUUID();
      writeRecord({
        userId: account.userId,
        sessionId: account.sessionId,
        serviceId: service.id,
        key,
        pending: true,
      });
      try {
        const next = await apiRequest<SkilledService>(
          "/skilled-worker-services/" + service.id + "/start",
          {
            method: "POST",
            body: { consent: true, publisherKey: key, transportMode: "DRIVE" },
          },
        );
        if (owner.current?.sessionId === account.sessionId) install(next, key);
        return next;
      } catch (error) {
        if (error instanceof ApiClientError && error.status < 500) {
          clearRecord(account.sessionId);
          throw error;
        }
        setMessage("Connecting automatically…");
        void recover();
        return undefined;
      }
    },
    [install, recover],
  );
  useEffect(() => {
    const id = session?.sessionId;
    if (
      previousOwner.current &&
      ((id && id !== previousOwner.current) ||
        sessionState === "guest" ||
        (session?.role && session.role !== "BLUE_COLLAR_WORKER"))
    )
      clearRecord(previousOwner.current);
    if (id) previousOwner.current = id;
    if (
      sessionState === "guest" ||
      (session?.role && session.role !== "BLUE_COLLAR_WORKER")
    ) {
      ++turn.current;
      setAuthority(undefined);
      setTestLocation(undefined);
      return;
    }
    if (session?.role === "BLUE_COLLAR_WORKER") void recover();
  }, [
    session?.sessionId,
    session?.userId,
    session?.role,
    sessionState,
    recover,
  ]);
  useEffect(() => {
    if (session?.role !== "BLUE_COLLAR_WORKER") return;
    const refresh = () => void recover();
    const timer = setInterval(() => {
      if (authorityRef.current || readRecord(owner.current)) refresh();
    }, 10000);
    window.addEventListener(serviceRefreshEvent, refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener(serviceRefreshEvent, refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [session?.sessionId, session?.role, recover]);
  return (
    <Context.Provider
      value={{
        serviceId: current?.service.id,
        message,
        state,
        restoring,
        begin,
        start: install,
        stop,
        testLocation:
          current?.service.id === testLocation?.serviceId
            ? testLocation
            : undefined,
        setTestLocation: (value) => {
          if (!locationTestingEnabled) return;
          if (value && value.serviceId !== current?.service.id) return;
          setState({ phase: "locating" });
          setTestLocation(value);
        },
      }}
    >
      {children}
      {current && (
        <WorkerPublisher
          service={current.service}
          socket={socket}
          publisherKey={current.key}
          onPaused={() => void recover(true)}
          onMessage={setMessage}
          onState={setState}
          testLocation={
            locationTestingEnabled &&
            current.service.id === testLocation?.serviceId
              ? testLocation
              : undefined
          }
        />
      )}
    </Context.Provider>
  );
}
export function useWorkerTracking() {
  const value = useContext(Context);
  if (!value) throw new Error("WorkerTrackingProvider is required");
  return value;
}
