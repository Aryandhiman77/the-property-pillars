"use client";
import { useRef, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Check, Copy, MapPin, Radio, Star } from "lucide-react";
import type { Socket } from "socket.io-client";
import {
  localePrefix,
  type SkilledService,
} from "@the-property-pillar/contracts";
import { imageSource } from "@/lib/image-source";
import { ServiceMap } from "./service-map";
import { ServiceProgress, serviceTime } from "./service-progress";
import { useServiceTracking } from "./tracking-view";
import { serviceDate, serviceLabel } from "./service-display";
import { WorkerContactActions } from "./worker-contact-actions";
import { WorkerRecommendations } from "./worker-discovery";
import { BuyerTestCoordinates } from "./buyer-test-coordinates";
import styles from "./worker-service-workspace.module.css";

type CompletionCode = {
  available: boolean;
  code?: string;
  expiresAt: string;
  lockedUntil?: string | null;
};
export function CustomerServiceWorkspace({
  service: s,
  socket,
  connected,
  locale,
  busy,
  error,
  otp,
  onReveal,
  onCopy,
  onCancel,
  stars,
  onStars,
  review,
  onReview,
  onSubmitReview,
  back,
}: {
  service: SkilledService;
  socket: Socket | null;
  connected: boolean;
  locale: string;
  busy: boolean;
  error: string;
  otp?: CompletionCode;
  onReveal: (regenerate?: boolean) => void;
  onCopy: () => void;
  onCancel: () => void;
  stars: number;
  onStars: (value: number) => void;
  review: string;
  onReview: (value: string) => void;
  onSubmitReview: (event: FormEvent<HTMLFormElement>) => void;
  back: () => void;
}) {
  const active = ["ACCEPTED", "EN_ROUTE", "ARRIVED"].includes(s.status);
  const tracking = useServiceTracking({
    service: s,
    socket,
    enabled: active && s.permissions.track,
  });
  const routeSection = useRef<HTMLElement | null>(null);
  const saved =
    tracking.snapshot?.selectedOrigin ?? tracking.snapshot?.startingOrigin;
  const point = tracking.visible ? tracking.point : undefined;
  const live = Boolean(point && tracking.status === "LIVE");
  const route = tracking.route,
    distance = route?.distanceMeters;
  const radius = s.arrival?.radiusMeters ?? 300;
  const arrival = Boolean(
    s.arrival?.detectedAt || tracking.snapshot?.arrivalDetectedAt,
  );
  const photo = imageSource(s.worker.photo);
  const locationLabel = !active
    ? serviceLabel(s.status)
    : point?.source === "TEST"
      ? "Test location"
      : live
        ? "Live location"
        : point
          ? "Last received location"
          : saved
            ? "Saved starting location"
            : "Waiting for worker location";
  return (
    <div
      className={styles.workspace}
      role="region"
      aria-label="Customer service workspace"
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
              {s.category} · Requested {serviceDate(s.createdAt)}
            </p>
          </div>
          <div className={styles.headingStatus}>
            <span className={styles.status} data-status={s.status}>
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
            ref={routeSection}
            aria-label="Worker location and route"
          >
            <div className={styles.cardHeading}>
              <h2>
                <MapPin size={23} />
                Track your skilled worker
              </h2>
              <span className={styles.locationBadge} data-live={live}>
                <Radio size={14} />
                {locationLabel}
              </span>
            </div>
            {active ? (
              <>
                <div className={styles.distanceStrip}>
                  <div>
                    <span>Road distance</span>
                    <strong>
                      {distance != null
                        ? distance < 1000
                          ? Math.round(distance) + " m"
                          : (distance / 1000).toFixed(1) + " km"
                        : "—"}
                    </strong>
                  </div>
                  <p>
                    {point?.source === "TEST"
                      ? "The worker is using manually entered test coordinates."
                      : live
                        ? "Your worker’s location updates automatically."
                        : point
                          ? "Showing the last received worker position. Updates reconnect automatically."
                          : saved
                            ? "Showing the worker’s saved starting pin until live tracking begins."
                            : "The worker’s location will appear here once shared."}
                  </p>
                </div>
                <ServiceMap
                  point={point ?? saved}
                  destination={tracking.destination}
                  geometry={route?.geometry}
                  arrivalRadiusMeters={radius}
                  workerPhoto={s.worker.photo}
                  customerPhoto={s.requester.photo}
                />
                <BuyerTestCoordinates
                  point={tracking.destination}
                  radiusMeters={radius}
                />
                <div className={styles.liveCaption}>
                  <span>
                    <i data-live={live} />
                    {locationLabel}
                  </span>
                  {point && (
                    <time dateTime={new Date(point.receivedAt).toISOString()}>
                      Last update{" "}
                      {serviceTime(new Date(point.receivedAt).toISOString())}
                    </time>
                  )}
                </div>
                <p className={styles.mapNote}>
                  Your arrival area: {radius} m.{" "}
                  {arrival
                    ? "Your completion code is ready."
                    : "Your completion code appears automatically when the worker reaches this area."}
                </p>
                {!route && tracking.snapshot?.routingReason === "NO_ROUTE" && (
                  <p className={styles.mapNote}>
                    Road routing is not available for this location in the
                    current regional dataset. Worker location updates continue.
                  </p>
                )}
              </>
            ) : (
              <div className={styles.closedMap}>
                <MapPin size={28} />
                {s.status === "PENDING"
                  ? "The worker’s starting location will be shared after acceptance."
                  : "This service has ended. Live location sharing is off."}
              </div>
            )}
            {s.destination && (
              <div className={styles.destination}>
                <div>
                  <small>Service address</small>
                  <strong>{s.destination.address}</strong>
                </div>
                <div>
                  <small>Landmark</small>
                  <strong>{s.destination.landmark || "Not provided"}</strong>
                </div>
                {active && (
                  <button
                    type="button"
                    onClick={() =>
                      routeSection.current
                        ?.querySelector<HTMLButtonElement>(
                          "[data-map-recenter]",
                        )
                        ?.click()
                    }
                  >
                    Recenter map
                  </button>
                )}
              </div>
            )}
          </section>
          <section className={`${styles.card} ${styles.details}`}>
            <h2>Worker &amp; service details</h2>
            <div className={styles.detailGrid}>
              <dl>
                <div>
                  <dt>Worker</dt>
                  <dd>{s.worker.name}</dd>
                </div>
                <div>
                  <dt>Work purpose</dt>
                  <dd>{s.category}</dd>
                </div>
                <div>
                  <dt>Service</dt>
                  <dd>{s.workType}</dd>
                </div>
                <div>
                  <dt>Requested</dt>
                  <dd>{serviceDate(s.createdAt)}</dd>
                </div>
              </dl>
              <dl>
                <div>
                  <dt>Customer</dt>
                  <dd>{s.destination?.contactName || s.requester.name}</dd>
                </div>
                <div>
                  <dt>Service address</dt>
                  <dd>
                    {s.destination?.address ||
                      [s.locality, s.city].filter(Boolean).join(", ")}
                  </dd>
                </div>
                {s.destination?.instructions && (
                  <div>
                    <dt>Instructions</dt>
                    <dd>{s.destination.instructions}</dd>
                  </div>
                )}
              </dl>
            </div>
            <p className={styles.workDescription}>{s.description}</p>
            <h3>Service activity</h3>
            <ol className={styles.activity}>
              {s.history.map((entry, index) => (
                <li key={entry.at + index} data-done="true">
                  <span
                    className={styles.activityDot}
                    data-current={index === s.history.length - 1}
                    data-done="true"
                  />
                  <strong>{serviceLabel(entry.status)}</strong>
                  <time dateTime={entry.at}>{serviceDate(entry.at)}</time>
                  {entry.reason && <p>{entry.reason}</p>}
                </li>
              ))}
            </ol>
            {s.cancellation && (
              <p>
                Cancelled by {s.cancellation.by}: {s.cancellation.reason}
              </p>
            )}
            {s.rejectionReason && <p>{s.rejectionReason}</p>}
            {s.interactions?.length ? (
              <details className={styles.disclosure}>
                <summary>Contact history</summary>
                <ul>
                  {s.interactions.map((entry, index) => (
                    <li key={entry.at + index}>
                      {serviceLabel(entry.source)} · {serviceDate(entry.at)}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        </div>
        <aside className={styles.sidebar}>
          <section className={styles.card}>
            <h2>Your skilled worker</h2>
            <div className={styles.workerIdentity}>
              {photo ? (
                <Image
                  src={photo}
                  alt={s.worker.name}
                  width={56}
                  height={56}
                  unoptimized
                />
              ) : (
                <span>{s.worker.name.slice(0, 1)}</span>
              )}
              <div>
                <strong>{s.worker.name}</strong>
                <p>
                  {s.category}
                  {s.worker.verified ? " · Verified" : ""}
                </p>
              </div>
            </div>
            {s.worker.about && <p>{s.worker.about}</p>}
            {s.worker.rate != null && (
              <p>
                <strong>
                  {new Intl.NumberFormat(locale, {
                    style: "currency",
                    currency: s.worker.currency || "INR",
                  }).format(s.worker.rate)}
                </strong>{" "}
                / {s.worker.rateType || "Service"}
              </p>
            )}
            {s.worker.rating != null && (
              <p>
                {s.worker.rating.toFixed(1)} ★ ({s.worker.reviewCount} reviews)
              </p>
            )}
            <WorkerContactActions
              worker={{
                id: s.worker.id,
                name: s.worker.name,
                trade: s.category,
                locale,
                travel: s.travelAvailable,
                busy: active,
              }}
              hasPhone={s.worker.hasPhone === true}
              part="phone"
            />
            <Link
              className={styles.outline}
              href={`${localePrefix(locale)}/advertisers/${s.worker.id}`}
            >
              View worker profile
            </Link>
          </section>
          <section className={styles.card}>
            <h2>Next step</h2>
            <div className={styles.nextState} data-started={arrival || live}>
              <span className={styles.signalDot} />
              <strong>
                {!active
                  ? serviceLabel(s.status)
                  : arrival
                    ? "Your completion code is ready"
                    : live
                      ? "Your worker is on the way"
                      : "Waiting for live tracking"}
              </strong>
            </div>
            <p>
              {s.status === "PENDING"
                ? "Your request has been sent. The worker will confirm it shortly."
                : s.status === "COMPLETED"
                  ? "Your service is complete. Thank you for confirming the work."
                  : !active
                    ? "Your service history is saved here."
                    : arrival
                      ? "Share your code only after the requested work is complete."
                      : live
                        ? "Follow your worker’s position on the map. No refresh is needed."
                        : "The saved starting pin stays visible until the worker starts live sharing."}
            </p>
          </section>
          {active && (
            <section
              className={styles.card}
              aria-label="Customer completion code"
            >
              <h2>Service completion OTP</h2>
              <p>
                Give this code to your worker only after the work is complete.
              </p>
              {otp?.available && otp.code ? (
                <>
                  <output
                    className={styles.customerOtp}
                    aria-label="Service Completion OTP"
                  >
                    {otp.code}
                  </output>
                  <small>Expires {serviceDate(otp.expiresAt)}</small>
                  <button
                    type="button"
                    className={styles.outline}
                    onClick={onCopy}
                  >
                    <Copy size={15} />
                    Copy code
                  </button>
                </>
              ) : (
                <p className={styles.codeWaiting}>
                  {otp && !otp.available
                    ? "This code is expired or locked. You can regenerate it after the cooldown."
                    : arrival
                      ? "Loading your completion code…"
                      : `Your code appears when the worker reaches your ${radius} m arrival area.`}
                </p>
              )}
              {s.permissions.otp && (
                <button
                  type="button"
                  className={styles.outline}
                  disabled={busy}
                  onClick={() => onReveal()}
                >
                  {otp?.available
                    ? "Refresh completion code"
                    : "Show completion code"}
                </button>
              )}
              {s.permissions.otp && otp && !otp.available && (
                <button
                  type="button"
                  className={styles.primary}
                  disabled={
                    busy ||
                    Boolean(
                      otp.lockedUntil &&
                      Date.parse(otp.lockedUntil) > Date.now(),
                    )
                  }
                  onClick={() => onReveal(true)}
                >
                  Regenerate completion code
                </button>
              )}
            </section>
          )}
          {s.permissions.cancel && active && (
            <section className={styles.card}>
              <h2>Service actions</h2>
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={onCancel}
              >
                Cancel service
              </button>
            </section>
          )}
          {s.status === "COMPLETED" && (
            <section className={styles.card}>
              <h2>Service completed</h2>
              <p>Completion was confirmed using your service OTP.</p>
              {s.review.submitted && <p>Your review has been submitted.</p>}
              {s.review.eligible && (
                <form className={styles.reviewForm} onSubmit={onSubmitReview}>
                  <h3>Write a review</h3>
                  <div
                    className={styles.reviewStars}
                    aria-label="Overall rating"
                  >
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-label={`${value} stars`}
                        aria-pressed={stars >= value}
                        onClick={() => onStars(value)}
                      >
                        <Star
                          size={24}
                          fill={stars >= value ? "currentColor" : "none"}
                        />
                      </button>
                    ))}
                  </div>
                  <label>
                    Your review
                    <textarea
                      required
                      minLength={10}
                      maxLength={2000}
                      value={review}
                      onChange={(event) => onReview(event.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    className={styles.primary}
                    disabled={busy || !stars}
                  >
                    Submit review
                  </button>
                </form>
              )}
            </section>
          )}
        </aside>
      </div>
      <div className={styles.recommendationSection}>
        <WorkerRecommendations service={s} locale={locale} />
      </div>
    </div>
  );
}
