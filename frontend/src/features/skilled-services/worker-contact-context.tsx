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
import Dialog from "@mui/material/Dialog";
import Link from "next/link";

import { Phone, X } from "lucide-react";

import { useAddressBook } from "@/features/addresses/address-book";
import { useSiteLocation } from "@/features/location/site-location";
import { HireWorkerDialog } from "./hire-worker-dialog";
import { SkilledWorkerCarousel } from "./worker-discovery";
import {
  localePrefix,
  skilledServiceCustomerRoles,
  type SkilledService,
  type WorkerContactSource,
  type WorkerRequestState,
} from "@the-property-pillar/contracts";
import type { AuthSession } from "@/features/auth/types";
import { loginHref, loginRequestEvent } from "@/features/auth/login-return";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { capabilities, type Capabilities } from "./request-service";
import { serviceRefreshEvent, useServiceSocket } from "./realtime";
import css from "./services.module.css";

export type ContactWorker = {
  id: string;
  name: string;
  trade: string;
  locale: string;
  travel?: boolean;
  busy?: boolean;
};
type Intent = { worker: ContactWorker; source: WorkerContactSource };
type State = {
  states: Record<string, WorkerRequestState>;
  phones: Record<string, string>;
  authorizedCalls: Record<string, boolean>;
  eligible: boolean;
  directRequest: boolean;
  register: (id: string) => () => void;
  start: (worker: ContactWorker, source: WorkerContactSource) => void;
};
const Context = createContext<State | null>(null),
  intentKey = "tpp:worker-contact-intent";
export function WorkerContactProvider({
  session,
  children,
}: {
  session: AuthSession | null | undefined;
  children: ReactNode;
}) {
  const addressBook = useAddressBook(),
    { place } = useSiteLocation();
  const contactLocation = place?.city
    ? place
    : addressBook.items.find((address) => address.isDefault);
  const [states, setStates] = useState<Record<string, WorkerRequestState>>({}),
    [phones, setPhones] = useState<Record<string, string>>({}),
    [intent, setIntent] = useState<Intent>(),
    [caps, setCaps] = useState<Capabilities>(),
    [fullForm, setFullForm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const ids = useRef(new Map<string, number>()),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    generation = useRef(0),
    submitting = useRef(false);
  const stateOwner = useRef(session),
    phoneTurn = useRef(0),
    createdRef = useRef(created);
  createdRef.current = created;
  const [authorizedCalls, setAuthorizedCalls] = useState<
    Record<string, boolean>
  >({});
  const [contactPopup, setContactPopup] = useState<{
    worker: ContactWorker;
    phone?: string;
    serviceId?: string;
    error?: string;
    loading?: boolean;
  }>();
  const eligible = Boolean(
    session &&
    skilledServiceCustomerRoles.some((role) => role === session.role),
  );
  const currentStates = useRef(states);
  currentStates.current = states;
  const hasActiveService=Object.values(states).some(item=>["ACCEPTED","EN_ROUTE","ARRIVED"].includes(item.status));
  const { socket } = useServiceSocket(hasActiveService?session:null);
  const phoneRequest = useCallback(
    async (worker: ContactWorker, source: WorkerContactSource) => {
      if (submitting.current) return;
      submitting.current = true;
      const active = session,
        turn = ++phoneTurn.current;
      setContactPopup({ worker, loading: true });
      try {
        const result = await apiRequest<{
          service: SkilledService;
          phone?: string;
        }>("/skilled-worker-services/contact", {
          method: "POST",
          body: {
            workerId: worker.id,
            source,
            idempotencyKey: crypto.randomUUID(),
            phoneOnly: true,
          },
        });
        if (stateOwner.current === active)
          createdRef.current(
            result,
            { worker, source },
            phoneTurn.current === turn,
          );
      } catch (e) {
        if (stateOwner.current === active && phoneTurn.current === turn)
          setContactPopup({
            worker,
            error:
              e instanceof Error
                ? e.message
                : "Contact details could not be loaded.",
          });
      } finally {
        submitting.current = false;
      }
    },
    [session],
  );
  const refresh = useCallback(async () => {
    const turn = ++generation.current,
      workers = [...ids.current.keys()];
    if (!session || !eligible || !workers.length) return;
    try {
      const pages = await Promise.all(
        Array.from({ length: Math.ceil(workers.length / 100) }, (_, index) =>
          apiRequest<{ items: WorkerRequestState[] }>(
            "/skilled-worker-services/worker-states?" +
              new URLSearchParams({
                workers: workers
                  .slice(index * 100, index * 100 + 100)
                  .join(","),
              }),
          ),
        ),
      );
      if (turn !== generation.current) return;
      setStates((old) => {
        const next = { ...old };
        for (const id of workers) delete next[id];
        for (const item of pages.flatMap((page) => page.items)) {
          const previous = old[item.workerId];
          next[item.workerId] =
            previous &&
            ((previous.id === item.id && previous.version > item.version) ||
              Date.parse(previous.createdAt) > Date.parse(item.createdAt))
              ? previous
              : {
                  ...item,
                  reviewSubmitted:
                    item.reviewSubmitted || previous?.reviewSubmitted === true,
                };
        }
        return JSON.stringify(next) === JSON.stringify(old) ? old : next;
      });
    } catch {
      /* Existing state stays visible; reconnect/poll retries authoritatively. */
    }
  }, [session, eligible]);
  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void refresh(), 40);
  }, [refresh]);
  const register = useCallback(
    (id: string) => {
      ids.current.set(id, (ids.current.get(id) ?? 0) + 1);
      schedule();
      return () => {
        const count = (ids.current.get(id) ?? 1) - 1;
        if (count) ids.current.set(id, count);
        else ids.current.delete(id);
      };
    },
    [schedule],
  );
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    invalidate();
    stateOwner.current = session;
    setStates({});
    setPhones({});
    setAuthorizedCalls({});
    phoneTurn.current++;
    setContactPopup(undefined);
    setIntent(undefined);
    setContactPopup(undefined);
    schedule();
    return () => {
      invalidate();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [session, schedule, invalidate]);
  useEffect(() => {
    const update = () => schedule(),
      poll = setInterval(() => {
        if (document.visibilityState === "visible") schedule();
      }, 30000);
    window.addEventListener(serviceRefreshEvent, update);
    window.addEventListener("focus", update);
    socket?.on("connect", update);
    return () => {
      clearInterval(poll);
      window.removeEventListener(serviceRefreshEvent, update);
      window.removeEventListener("focus", update);
      socket?.off("connect", update);
    };
  }, [schedule, socket]);
  useEffect(() => {
    if (!session) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(intentKey) ?? "null");
      sessionStorage.removeItem(intentKey);
      if (
        eligible &&
        saved?.expires > Date.now() &&
        ["HIRE", "CALL", "SHOW_NUMBER"].includes(saved.source) &&
        typeof saved.worker?.id === "string" &&
        saved.worker.id.length <= 100
      )
        if (saved.source === "HIRE")
          setIntent({ worker: saved.worker, source: saved.source });
        else void phoneRequest(saved.worker, saved.source);
    } catch {}
  }, [session, eligible, phoneRequest]);
  useEffect(() => {
    if (!intent || !session) return;
    let active = true;
    setError("");
    setCaps(undefined);
    setFullForm(false);
    void capabilities()
      .then((value) => {
        if (active) {
          setCaps({
            ...value,
            instantAvailable:
              value.instantAvailable &&
              intent.worker.travel === true &&
              !intent.worker.busy,
          });
          const state = currentStates.current[intent.worker.id];
          setFullForm(
            !state ||
              state.contactOnly === true ||
              ["COMPLETED", "CANCELLED", "REJECTED"].includes(state.status),
          );
        }
      })
      .catch(() => {
        if (active)
          setError("Service availability could not be loaded. Please retry.");
      });
    return () => {
      active = false;
    };
  }, [intent, session]);
  function start(worker: ContactWorker, source: WorkerContactSource) {
    if (!session) {
      try {
        sessionStorage.setItem(
          intentKey,
          JSON.stringify({ worker, source, expires: Date.now() + 600000 }),
        );
      } catch {}
      if (
        window.dispatchEvent(new Event(loginRequestEvent, { cancelable: true }))
      )
        window.location.assign(
          loginHref(
            worker.locale,
            window.location.pathname + window.location.search,
          ),
        );
      return;
    }
    if (!eligible) return;
    if (source !== "HIRE") {
      setIntent(undefined);
      void phoneRequest(worker, source);
      return;
    }
    phoneTurn.current++;
    setContactPopup(undefined);
    setIntent({ worker, source });
  }
  function created(
    result: { service: SkilledService; phone?: string },
    action?: Intent,
    showPopup = true,
  ) {
    if (stateOwner.current !== session) return;
    generation.current++;
    setStates((old) => ({
      ...old,
      [result.service.worker.id]: {
        workerId: result.service.worker.id,
        id: result.service.id,
        status: result.service.status,
        mode: result.service.mode,
        createdAt: result.service.createdAt,
        acceptedAt: result.service.acceptedAt,
        trackingAvailable:
          result.service.permissions.track &&
          result.service.tracking?.status === "ACTIVE",
        reviewSubmitted: result.service.review.submitted,
        version: result.service.version,
        contactOnly: result.service.contactOnly,
      },
    }));
    if (result.phone)
      setPhones((old) => ({
        ...old,
        [result.service.worker.id]: result.phone!,
      }));
    window.dispatchEvent(
      new CustomEvent(serviceRefreshEvent, {
        detail: { workerId: result.service.worker.id },
      }),
    );
    if (
      ["CALL", "SHOW_NUMBER"].includes(
        action?.source ?? intent?.source ?? "",
      ) &&
      result.phone &&
      showPopup
    ) {
      setAuthorizedCalls((old) => ({
        ...old,
        [result.service.worker.id]: true,
      }));
      setContactPopup({
        worker: action?.worker ?? intent!.worker,
        phone: result.phone,
        serviceId: result.service.id,
      });
    }
    if (!action || action.source === "HIRE") setIntent(undefined);
  }
  async function reuse() {
    if (!intent || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      created(
        await apiRequest<{ service: SkilledService; phone?: string }>(
          "/skilled-worker-services/contact",
          {
            method: "POST",
            body: {
              workerId: intent.worker.id,
              source: intent.source,
              idempotencyKey: crypto.randomUUID(),
            },
          },
        ),
      );
    } catch (failure) {
      if (
        failure instanceof ApiClientError &&
        failure.code === "SERVICE_CONFIRMATION_REQUIRED"
      )
        setFullForm(true);
      else
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not contact this worker.",
        );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <Context.Provider
      value={{
        states: stateOwner.current === session ? states : {},
        phones: stateOwner.current === session ? phones : {},
        authorizedCalls: stateOwner.current === session ? authorizedCalls : {},
        eligible: !session || eligible,
        directRequest: false,
        register,
        start,
      }}
    >
      {children}
      {contactPopup && session && stateOwner.current === session && (
        <Dialog
          open
          onClose={() => {
            phoneTurn.current++;
            setContactPopup(undefined);
          }}
          maxWidth="md"
          fullWidth
          scroll="paper"
          PaperProps={{ className: css.modal + " " + css.phoneModal }}
          aria-labelledby="worker-phone-heading"
        >
          <header className={css.modalHead}>
            <h2 id="worker-phone-heading">
              {contactPopup.error
                ? "Contact unavailable"
                : "Worker contact details"}
            </h2>
            <button
              type="button"
              className={css.close}
              aria-label="Close contact details"
              onClick={() => {
                phoneTurn.current++;
                setContactPopup(undefined);
              }}
            >
              <X size={20} />
            </button>
          </header>
          <div className={css.form}>
            <strong>{contactPopup.worker.name}</strong>
            <p>{contactPopup.worker.trade}</p>
            {contactPopup.loading && (
              <p role="status">Loading your enquiry and contact details…</p>
            )}
            {contactPopup.phone && (
              <>
                <p>
                  <bdi>{contactPopup.phone}</bdi>
                </p>
                <a className={css.primary} href={"tel:" + contactPopup.phone}>
                  <Phone size={16} /> Call now
                </a>
              </>
            )}
            {contactPopup.serviceId && (
              <Link
                className={css.secondary}
                href={workerServiceHref(
                  contactPopup.worker.locale,
                  contactPopup.serviceId,
                )}
              >
                View enquiry
              </Link>
            )}
            {contactPopup.error && (
              <>
                <p role="alert" className={css.error}>
                  {contactPopup.error}
                </p>
                <Link
                  className={css.primary}
                  href={`${localePrefix(contactPopup.worker.locale)}/dashboard?view=profile`}
                  onClick={() => {
                    phoneTurn.current++;
                    setContactPopup(undefined);
                  }}
                >
                  Update profile and location
                </Link>
              </>
            )}
            {contactPopup.phone && (
              <>
                <button
                  type="button"
                  className={css.secondary}
                  onClick={() => start(contactPopup.worker, "HIRE")}
                >
                  Hire this worker
                </button>
                <SkilledWorkerCarousel
                  locale={contactPopup.worker.locale}
                  title="Similar workers in this location"
                  subtitle="Explore other workers serving this area."
                  trade={contactPopup.worker.trade}
                  exclude={contactPopup.worker.id}
                  city={contactLocation?.city}
                  origin={
                    contactLocation?.latitude != null &&
                    contactLocation.longitude != null
                      ? {
                          latitude: contactLocation.latitude,
                          longitude: contactLocation.longitude,
                        }
                      : contactLocation?.city
                        ? undefined
                        : addressBook.fix
                  }
                  country={contactLocation?.countryCode}
                />
              </>
            )}
          </div>
        </Dialog>
      )}
      {intent &&
        session &&
        eligible &&
        (fullForm && caps ? (
          <HireWorkerDialog
            key={intent.worker.id + intent.source}
            worker={intent.worker}
            caps={caps}
            onCreated={created}
            close={() => setIntent(undefined)}
          />
        ) : (
          <Dialog
            open
            onClose={() => {
              if (!busy) setIntent(undefined);
            }}
            maxWidth="sm"
            fullWidth
            PaperProps={{ className: css.modal }}
            aria-labelledby="worker-contact-heading"
          >
            <div className={css.form}>
              <h2 id="worker-contact-heading">Contact {intent.worker.name}</h2>
              <p>
                {intent.source === "SHOW_NUMBER"
                  ? "Showing this worker's contact number will also record a service enquiry interaction."
                  : intent.source === "CALL"
                    ? "Calling this worker will also record a service enquiry interaction."
                    : "Your existing service enquiry will be reused."}{" "}
                Your unresolved enquiry will be reused; no duplicate request
                will be sent.
              </p>
              {error && (
                <p role="alert" className={css.error}>
                  {error}
                </p>
              )}
              <div className={css.actions}>
                <button
                  className={css.primary}
                  disabled={busy || !caps}
                  onClick={() => void reuse()}
                >
                  Confirm &amp; Continue
                </button>
                <button
                  className={css.secondary}
                  disabled={busy}
                  onClick={() => setIntent(undefined)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </Dialog>
        ))}
    </Context.Provider>
  );
}
export function useWorkerContact(workerId: string) {
  const context = useContext(Context);
  const register = context?.register;
  useEffect(() => register?.(workerId), [register, workerId]);
  return {
    state: context?.states[workerId],
    phone: context?.phones[workerId],
    canDial: context?.authorizedCalls[workerId] === true,
    eligible: context?.eligible ?? false,
    directRequest: context?.directRequest ?? false,
    start: context?.start,
  };
}
export function workerServiceHref(locale: string, id: string) {
  return `${localePrefix(locale)}/dashboard?view=skilled-services&service=${encodeURIComponent(id)}`;
}
