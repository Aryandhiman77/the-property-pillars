"use client";
import { useRef, type ClipboardEvent } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  MapPin,
  Navigation,
  Radio,
} from "lucide-react";
import type { Socket } from "socket.io-client";
import type { SkilledService } from "@the-property-pillar/contracts";
import { InquiryActivity } from "@/features/dashboard/inquiry-activity";
import { ServiceMap } from "./service-map";
import { useServiceTracking } from "./tracking-view";
import { useWorkerTracking } from "./worker-tracking-context";
import { serviceDate, serviceLabel } from "./service-display";
import { ServiceProgress, serviceTime as time } from "./service-progress";
import { WorkerTestLocation } from "./worker-test-location";
import { locationTestingEnabled } from "./location-testing";
import styles from "./worker-service-workspace.module.css";

export function WorkerServiceWorkspace({
  service: s,
  socket,
  connected,
  locale,
  busy,
  error,
  code,
  onCode,
  onStart,
  onCancel,
  onComplete,
  back,
}: {
  service: SkilledService;
  socket: Socket | null;
  connected: boolean;
  locale: string;
  busy: boolean;
  error: string;
  code: string;
  onCode: (value: string) => void;
  onStart: () => void;
  onCancel: () => void;
  onComplete: () => void;
  back: () => void;
}) {
  const sharing = useWorkerTracking(),
    tracking = useServiceTracking({ service: s, socket, workerView: true });
  const inputs = useRef<Array<HTMLInputElement | null>>([]),
    mapSection = useRef<HTMLElement | null>(null);
  const active = ["ACCEPTED", "EN_ROUTE", "ARRIVED"].includes(s.status),
    started = Boolean(s.tracking?.startedAt && s.tracking.canReconnect),
    live = tracking.status === "LIVE" && tracking.visible;
  const route = tracking.route,
    distance = route?.distanceMeters;
  const arrival = Boolean(
    s.arrival?.detectedAt || tracking.snapshot?.arrivalDetectedAt,
  );
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const value = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    if (value) {
      event.preventDefault();
      onCode(value);
      inputs.current[Math.min(value.length, 5)]?.focus();
    }
  };
  return (
    <div
      className={styles.workspace}
      role="region"
      aria-label="Worker service workspace"
    >
      <header className={styles.heading}>
        <button type="button" className={styles.back} onClick={back}>
          <ArrowLeft size={18} />
          All service requests
        </button>
        <div className={styles.titleRow}>
          <div>
            <h1>{s.workType}</h1>
            <p>
              {s.category} · Instant service · Requested{" "}
              {serviceDate(s.createdAt)}
            </p>
          </div>
          <div className={styles.headingStatus}>
            <span className={styles.status}>
              <Check size={16} />
              {serviceLabel(s.status)}
            </span>
            <span className={styles.connection}>
              <i data-live={connected} />
              {connected
                ? "Live updates connected"
                : "Connecting automatically"}
            </span>
          </div>
        </div>
      </header>
      <ServiceProgress service={s} />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.columns}>
        <div className={styles.main}>
          <section
            className={`${styles.card} ${styles.route}`}
            ref={mapSection}
            aria-label="Route to customer"
          >
            <div className={styles.cardHeading}>
              <h2>
                <MapPin size={23} />
                Route to customer
              </h2>
              <span className={styles.locationBadge} data-live={live}>
                <Radio size={14} />
                {!active
                  ? serviceLabel(s.status)
                  : !started
                    ? "Ready to start"
                    : tracking.point?.source === "TEST"
                      ? "Test location"
                      : live
                        ? "Live location"
                        : "Connecting automatically"}
              </span>
            </div>
            <div className={styles.distanceStrip}>
              <div>
                <span>Distance</span>
                <strong>
                  {distance != null
                    ? distance < 1000
                      ? Math.round(distance) + " m"
                      : (distance / 1000).toFixed(1) + " km"
                    : "—"}
                </strong>
                <small>
                  {route
                    ? "By road"
                    : started
                      ? "Updating automatically"
                      : "Starts with service"}
                </small>
              </div>
              <p>
                {started
                  ? "Your route updates with your location."
                  : "Your selected starting location is shared with the customer."}
              </p>
            </div>
            {active ? (
              <ServiceMap
                point={
                  tracking.visible
                    ? tracking.point
                    : (tracking.snapshot?.selectedOrigin ??
                      tracking.snapshot?.startingOrigin)
                }
                destination={tracking.destination}
                geometry={route?.geometry}
                arrivalRadiusMeters={s.arrival?.radiusMeters ?? 300}
                workerPhoto={s.worker.photo}
                customerPhoto={s.requester.photo}
              />
            ) : (
              <div className={styles.closedMap}>
                <Check size={28} />
                {s.status === "COMPLETED"
                  ? "Service completed. Location sharing has ended."
                  : "This service has ended. Location sharing is off."}
              </div>
            )}
            {active && locationTestingEnabled && (
              <WorkerTestLocation
                key={s.id}
                serviceId={s.id}
                started={started}
                point={
                  tracking.visible
                    ? tracking.point
                    : (tracking.snapshot?.selectedOrigin ??
                      tracking.snapshot?.startingOrigin)
                }
              />
            )}
            {active && !started && (
              <div className={styles.startRow}>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy || sharing.restoring}
                  onClick={onStart}
                >
                  <Navigation size={18} />
                  {busy ? "Starting service…" : "Start this service"}
                </button>
                <small>
                  Share your live location with this customer until the service
                  is completed or cancelled.
                </small>
              </div>
            )}
            {active && started && (
              <div className={styles.liveCaption}>
                <span>
                  <i data-live={live} />
                  {tracking.point?.source === "TEST"
                    ? "Manual test location"
                    : live
                      ? "Location updates automatically"
                      : sharing.message || "Connecting automatically…"}
                </span>
                {tracking.point && (
                  <time
                    dateTime={new Date(tracking.point.receivedAt).toISOString()}
                  >
                    Last update{" "}
                    {time(new Date(tracking.point.receivedAt).toISOString())}
                  </time>
                )}
              </div>
            )}
            <div className={styles.destination}>
              <div>
                <small>Destination</small>
                <strong>
                  {s.destination?.address ||
                    "Address available for an active service"}
                </strong>
              </div>
              <div>
                <small>Landmark</small>
                <strong>{s.destination?.landmark || "Not provided"}</strong>
              </div>
              {active && (
                <button
                  type="button"
                  onClick={() => {
                    mapSection.current
                      ?.querySelector<HTMLButtonElement>("[data-map-recenter]")
                      ?.click();
                    mapSection.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    });
                  }}
                >
                  <ArrowUpRight size={16} />
                  View destination
                </button>
              )}
            </div>
            {active && (
              <p className={styles.mapNote}>
                Customer arrival area: {s.arrival?.radiusMeters ?? 300} m · Road
                estimates exclude live traffic.
              </p>
            )}
          </section>
          <section className={`${styles.card} ${styles.details}`}>
            <h2>Customer &amp; service details</h2>
            <div className={styles.detailGrid}>
              <dl>
                <div>
                  <dt>Customer</dt>
                  <dd>{s.requester.name}</dd>
                </div>
                <div>
                  <dt>Category</dt>
                  <dd>{s.category}</dd>
                </div>
                <div>
                  <dt>Service</dt>
                  <dd>{s.workType}</dd>
                </div>
                <div>
                  <dt>Contact source</dt>
                  <dd>{serviceLabel(s.contactSource || "HIRE")}</dd>
                </div>
              </dl>
              <dl>
                <div>
                  <dt>Service destination</dt>
                  <dd>
                    {s.destination?.address ||
                      "Not shared for this service state"}
                  </dd>
                </div>
                <div>
                  <dt>Landmark</dt>
                  <dd>{s.destination?.landmark || "Not provided"}</dd>
                </div>
                {s.destination?.contactPhone && (
                  <div>
                    <dt>Customer phone</dt>
                    <dd>
                      <a href={"tel:" + s.destination.contactPhone}>
                        {s.destination.contactPhone}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
            <p className={styles.workDescription}>{s.description}</p>
            <h3>Service activity</h3>
            <ol className={styles.activity}>
              {s.history.map((entry, index) => (
                <li key={entry.at + index}>
                  <span
                    className={styles.activityDot}
                    data-current={index === s.history.length - 1}
                  />
                  <strong>{serviceLabel(entry.status)}</strong>
                  <time dateTime={entry.at}>{serviceDate(entry.at)}</time>
                  {entry.reason && <p>{entry.reason}</p>}
                </li>
              ))}
            </ol>
            <details className={styles.disclosure}>
              <summary>
                Internal notes
                <ChevronDown size={16} />
              </summary>
              <InquiryActivity id={s.id} locale={locale} />
            </details>
            <details className={styles.disclosure}>
              <summary>
                Contact history
                <ChevronDown size={16} />
              </summary>
              {s.interactions?.length ? (
                <ul>
                  {s.interactions.map((entry, index) => (
                    <li key={entry.at + index}>
                      {serviceLabel(entry.source)} · {serviceDate(entry.at)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  This service was requested through{" "}
                  {serviceLabel(s.contactSource || "HIRE").toLowerCase()}.
                </p>
              )}
            </details>
          </section>
        </div>
        <aside className={styles.sidebar}>
          <section className={styles.card}>
            <h2>Next step</h2>
            <div className={styles.nextState} data-started={started}>
              <span className={styles.signalDot} />
              <strong>
                {!active
                  ? serviceLabel(s.status)
                  : !started
                    ? "Ready to start your service"
                    : arrival
                      ? "Customer completion code is ready"
                      : live
                        ? "Live location sharing is active"
                        : "Connecting your live location"}
              </strong>
            </div>
            <p>
              {!active
                ? "Your service history is saved here."
                : !started
                  ? "Choose Start this service below the map to begin automatic location updates."
                  : arrival
                    ? "You are within the customer’s arrival area. Ask for their completion OTP only after the work is finished."
                    : "Your location and route update automatically. No manual resume is needed."}
            </p>
            {started && sharing.state.phase === "permission" && (
              <p className={styles.permission}>{sharing.message}</p>
            )}
          </section>
          {s.permissions.cancel && (
            <section className={styles.card}>
              <h2>Service actions</h2>
              <button
                type="button"
                className={styles.danger}
                onClick={onCancel}
                disabled={busy}
              >
                Cancel service
              </button>
            </section>
          )}
          {active && s.permissions.complete && (
            <form
              className={styles.card}
              onSubmit={(event) => {
                event.preventDefault();
                if (/^[0-9]{6}$/.test(code) && !busy) onComplete();
              }}
            >
              <h2>Complete service</h2>
              <p>Enter the customer&apos;s code after completing the work.</p>
              <fieldset className={styles.otpField}>
                <legend>Completion OTP</legend>
                <div className={styles.otpDigits}>
                  {Array.from({ length: 6 }, (_, index) => (
                    <input
                      key={index}
                      ref={(node) => {
                        inputs.current[index] = node;
                      }}
                      aria-label={"Completion OTP digit " + (index + 1)}
                      value={code[index] || ""}
                      inputMode="numeric"
                      autoComplete={index === 0 ? "one-time-code" : "off"}
                      maxLength={index === 0 ? 6 : 1}
                      disabled={busy}
                      onPaste={paste}
                      onChange={(event) => {
                        const value = event.target.value.replace(/\D/g, "");
                        if (value.length > 1) {
                          onCode(value.slice(0, 6));
                          inputs.current[Math.min(value.length, 5)]?.focus();
                          return;
                        }
                        const digits = code.padEnd(6, " ").split("");
                        digits[index] = value || " ";
                        onCode(digits.join("").trimEnd());
                        if (value)
                          inputs.current[Math.min(index + 1, 5)]?.focus();
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Backspace" && !code[index])
                          inputs.current[Math.max(0, index - 1)]?.focus();
                        if (event.key === "ArrowLeft")
                          inputs.current[Math.max(0, index - 1)]?.focus();
                        if (event.key === "ArrowRight")
                          inputs.current[Math.min(5, index + 1)]?.focus();
                      }}
                    />
                  ))}
                </div>
              </fieldset>
              <button
                type="submit"
                className={styles.primary}
                disabled={busy || !/^[0-9]{6}$/.test(code)}
              >
                {busy ? "Verifying…" : "Verify OTP & complete"}
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
