"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  localePrefix,
  type SkilledService,
  skilledServiceCustomerRoles,
} from "@the-property-pillar/contracts";
import type { AuthSession } from "@/features/auth/types";
import { apiRequest } from "@/lib/api/client";
import { imageSource } from "@/lib/image-source";
import {
  useListingSearch,
  updateListingSearch,
  listingPage,
} from "@/features/marketplace/use-listing-search";
import { useServiceSocket, serviceRefreshEvent } from "./realtime";
import { ServiceDetail, serviceLabel } from "./service-detail";
import { ServiceDates } from "./service-dates";
import { ServiceArrivalSummary } from "./tracking-view";
import css from "./services.module.css";
type Page = {
  items: SkilledService[];
  page: number;
  pageSize: number;
  total: number;
  counts?: Record<string, number>;
  serverTimestamp: number;
};
type Summary = {
  counts: Record<string, number>;
  deliveryFailures: number;
  pendingDelivery: number;
  activeTracking: number;
  routing: { available: boolean; provider: string };
  failedDeliveries: {
    id: string;
    eventName: string;
    attempts: number;
    failedAt: string;
    service: { reference: string };
  }[];
};
type Review = {
  id: string;
  stars: number;
  body: string;
  hiddenAt: string | null;
  createdAt: string;
  advertiser: { fullName: string };
  reviewer: { fullName: string };
};
export function ServiceRequestsDashboard({
  session,
  locale,
}: {
  session: AuthSession;
  locale: string;
}) {
  const search = useListingSearch(),
    selected = search.get("service"),
    page = listingPage(search.get("servicePage")),
    status = search.get("serviceStatus") || "ALL",
    admin = session.role === "ADMIN",
    worker = session.role === "BLUE_COLLAR_WORKER";
  const [data, setData] = useState<Page>(),
    [detail, setDetail] = useState<SkilledService>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [summary, setSummary] = useState<Summary>(),
    [reviewMode, setReviewMode] = useState(false),
    [reviews, setReviews] = useState<Review[]>([]),
    [reason, setReason] = useState("");
  const sequence = useRef(0),
    { connected, socket } = useServiceSocket(session);
  const allowed =
      admin ||
      worker ||
      skilledServiceCustomerRoles.some((role) => role === session.role),
    endpoint = admin
      ? "admin/requests"
      : worker
        ? "received-requests"
        : "my-requests";
  const load = useCallback(
    async (next?: SkilledService) => {
      if (!allowed) return;
      const turn = ++sequence.current;
      setError("");
      try {
        if (selected) {
          const item =
            next ??
            (await apiRequest<SkilledService>(
              "/skilled-worker-services/" + encodeURIComponent(selected),
            ));
          if (turn === sequence.current)
            setDetail((current) =>
              current && JSON.stringify(current) === JSON.stringify(item)
                ? current
                : item,
            );
        } else {
          const result = await apiRequest<Page>(
            "/skilled-worker-services/" +
              endpoint +
              "?" +
              new URLSearchParams({
                page: String(page),
                status,
                q: search.get("serviceSearch") || "",
              }),
          );
          if (turn === sequence.current)
            setData((current) =>
              current && JSON.stringify(current) === JSON.stringify(result)
                ? current
                : result,
            );
        }
        if (admin) {
          const stats = await apiRequest<Summary>(
            "/skilled-worker-services/admin/summary",
          );
          if (turn === sequence.current) setSummary(stats);
          if (reviewMode) {
            const result = await apiRequest<{ items: Review[] }>(
              "/skilled-worker-services/admin/reviews",
            );
            if (turn === sequence.current) setReviews(result.items);
          }
        }
      } catch (e) {
        if (turn === sequence.current)
          setError(
            e instanceof Error
              ? e.message
              : "Service requests could not be loaded.",
          );
      } finally {
        if (turn === sequence.current) setLoading(false);
      }
    },
    [allowed, selected, endpoint, page, status, admin, reviewMode, search],
  );
  useEffect(() => {
    const activeSequence = sequence;
    setLoading(true);
    setDetail(undefined);
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 120);
    };
    window.addEventListener(serviceRefreshEvent, refresh);
    const fallback = setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    return () => {
      activeSequence.current++;
      clearTimeout(timer);
      clearInterval(fallback);
      window.removeEventListener(serviceRefreshEvent, refresh);
    };
  }, [load]);
  if (!allowed)
    return (
      <p role="alert">Your active account cannot access service requests.</p>
    );
  if (selected)
    return detail ? (
      <ServiceDetail
        key={detail.id}
        service={detail}
        session={session}
        locale={locale}
        initialAction={search.get("serviceAction")}
        update={load}
        back={() =>
          updateListingSearch({ service: "", serviceAction: "" }, true)
        }
      />
    ) : (
      <section className={css.root}>
        <button
          className={css.secondary}
          onClick={() => updateListingSearch({ service: "" })}
        >
          All service requests
        </button>
        <p role={error ? "alert" : "status"}>
          {error || "Loading service request…"}
        </p>
        {error && (
          <button className={css.secondary} onClick={() => void load()}>
            Retry
          </button>
        )}
      </section>
    );
  const title = admin
    ? "Skilled worker services"
    : worker
      ? "Service Requests"
      : "My Service Requests";
  return (
    <section className={css.root}>
      <header className={css.head}>
        <div>
          <h1>{title}</h1>
          <p className={css.muted}>
            {admin
              ? "Operational service activity, delivery failures and review moderation."
              : worker
                ? "Manage new requests, accepted work and completed services."
                : "Follow your skilled worker requests and completed service history."}
          </p>
        </div>
        {!worker && !admin && (
          <Link
            href={`${localePrefix(locale)}/workers`}
            className={css.primary}
          >
            Find a skilled worker
          </Link>
        )}
      </header>
      <p className={css.small}>
        {connected
          ? "Live updates connected"
          : "Connecting live updates. Request history is saved securely."}
      </p>
      {admin && summary && (
        <>
          <div className={css.summaryGrid}>
            {[
              "PENDING",
              "ACCEPTED",
              "EN_ROUTE",
              "ARRIVED",
              "COMPLETED",
              "CANCELLED",
              "REJECTED",
            ].map((state) => (
              <div className={css.panel} key={state}>
                <span className={css.small}>{serviceLabel(state)}</span>
                <strong>{summary.counts[state] ?? 0}</strong>
              </div>
            ))}
          </div>
          <p className={css.notice}>
            {summary.deliveryFailures} failed deliveries ·{" "}
            {summary.pendingDelivery} emails awaiting delivery
            {" · "}
            {summary.activeTracking} active tracking sessions · Routing{" "}
            {summary.routing?.available ? "available" : "unavailable"}
          </p>
          {summary.failedDeliveries?.map((job) => (
            <div className={css.panel} key={job.id}>
              <strong>Service notification delivery</strong>
              <p className={css.small}>
                {job.eventName} · {job.attempts} attempts ·{" "}
                {new Date(job.failedAt).toLocaleString()}
              </p>
              <button
                type="button"
                className={css.secondary}
                onClick={async (event) => {
                  const button = event.currentTarget;
                  button.disabled = true;
                  try {
                    await apiRequest(
                      "/skilled-worker-services/admin/deliveries/" +
                        job.id +
                        "/retry",
                      { method: "POST", body: {} },
                    );
                    await load();
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Retry could not be queued.",
                    );
                  } finally {
                    button.disabled = false;
                  }
                }}
              >
                Retry delivery
              </button>
            </div>
          ))}
          <div className={css.actions}>
            <button
              className={css.secondary}
              onClick={() => setReviewMode((value) => !value)}
            >
              {reviewMode ? "Show service requests" : "Moderate worker reviews"}
            </button>
          </div>
        </>
      )}
      {reviewMode && admin ? (
        <div className={css.stack} style={{ marginTop: 16 }}>
          <label className={css.field}>
            Moderation reason
            <textarea
              value={reason}
              minLength={3}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              placeholder="State the reason before changing a review's visibility"
            />
          </label>
          {reviews.map((review) => (
            <article className={css.panel} key={review.id}>
              <h3>
                {review.reviewer.fullName} → {review.advertiser.fullName}
              </h3>
              <p>
                {review.stars} / 5 ·{" "}
                {new Date(review.createdAt).toLocaleDateString()}
              </p>
              <p>{review.body}</p>
              <button
                type="button"
                className={css.secondary}
                disabled={reason.trim().length < 3}
                onClick={async () => {
                  try {
                    await apiRequest(
                      "/skilled-worker-services/admin/reviews/" + review.id,
                      {
                        method: "PATCH",
                        body: { hidden: !review.hiddenAt, reason },
                      },
                    );
                    await load();
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : "Moderation failed.",
                    );
                  }
                }}
              >
                {review.hiddenAt ? "Restore review" : "Hide review"}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <>
          <div className={css.toolbar}>
            <label className={css.field} style={{ width: "100%" }}>
              Search service requests
              <input
                placeholder="Worker, customer or requested service"
                defaultValue={search.get("serviceSearch") || ""}
                onChange={(event) =>
                  updateListingSearch({
                    serviceSearch: event.target.value,
                    servicePage: "",
                  })
                }
              />
            </label>
            <div className={css.tabs} aria-label="Service request filters">
              {[
                ["ALL", "All Requests"],
                ["PENDING", "Pending"],
                ["ACCEPTED", "Accepted"],
                ["EN_ROUTE", "On the Way"],
                ["ARRIVED", "Arrived"],
                ["COMPLETED", "Completed"],
                ["CANCELLED", "Cancelled"],
                ["REJECTED", "Rejected"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() =>
                    updateListingSearch({
                      serviceStatus: value === "ALL" ? "" : value,
                      servicePage: "",
                    })
                  }
                >
                  {label}
                  {data?.counts
                    ? " (" +
                      (value === "ALL"
                        ? Object.values(data.counts).reduce((a, b) => a + b, 0)
                        : (data.counts[value] ?? 0)) +
                      ")"
                    : ""}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p role="alert" className={css.error}>
              {error}{" "}
              <button
                type="button"
                onClick={() => void load()}
                className={css.secondary}
              >
                Retry
              </button>
            </p>
          )}
          {loading && !data ? (
            <p role="status">Loading saved service requests…</p>
          ) : !data?.items.length ? (
            <div className={css.empty}>
              <h2>No service requests here yet</h2>
              <p className={css.muted}>
                New requests and service history will appear here.
              </p>
            </div>
          ) : (
            <div className={css.grid}>
              {data.items.map((item) => {
                const personName = worker
                  ? item.requester.name
                  : item.worker.name;
                const photo = worker
                  ? undefined
                  : imageSource(item.worker.photo);
                return (
                  <article key={item.id} className={css.card}>
                    <div className={css.identity}>
                      {photo ? (
                        <Image
                          src={photo}
                          alt={personName}
                          width={48}
                          height={48}
                          unoptimized
                          className={css.avatar}
                        />
                      ) : (
                        <span className={css.avatar}>
                          {personName.slice(0, 1)}
                        </span>
                      )}
                      <div>
                        <h3>{personName}</h3>
                        <p className={css.muted}>{item.category}</p>
                      </div>
                    </div>
                    <div className={css.actions}>
                      <span className={css.badge} data-status={item.status}>
                        {serviceLabel(item.status)}
                      </span>
                      <span className={css.small}>
                        {item.mode === "INSTANT"
                          ? "Instant service"
                          : "Normal request"}
                      </span>
                    </div>
                    <div>
                      <strong>{item.workType}</strong>
                      <p>{item.description}</p>
                      <p>
                        {item.locality}, {item.city}
                      </p>
                      <ServiceDates
                        service={item}
                        serverNow={data.serverTimestamp}
                      />
                      {(item.permissions.track || item.permissions.share) &&
                        item.status !== "ARRIVED" && (
                          <ServiceArrivalSummary
                            service={item}
                            socket={socket}
                            workerView={worker}
                          />
                        )}
                    </div>
                    <div className={css.actions}>
                      <button
                        type="button"
                        className={css.primary}
                        onClick={() =>
                          updateListingSearch(
                            { service: item.id, serviceAction: "" },
                            true,
                          )
                        }
                      >
                        {item.permissions.track
                          ? "Track Service"
                          : item.review.eligible
                            ? "Write a Review"
                            : "View Details"}
                      </button>
                      {(["accept", "reject", "cancel"] as const)
                        .filter((action) => item.permissions[action])
                        .map((action) => (
                          <button
                            type="button"
                            key={action}
                            className={
                              action === "cancel" ? css.danger : css.secondary
                            }
                            onClick={() =>
                              updateListingSearch(
                                { service: item.id, serviceAction: action },
                                true,
                              )
                            }
                          >
                            {action === "accept"
                              ? "Accept Request"
                              : action === "reject"
                                ? "Reject Request"
                                : "Cancel Service"}
                          </button>
                        ))}
                      {item.review.submitted && (
                        <span className={css.small}>Review Submitted</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {data && data.total > data.pageSize && (
            <nav className={css.pager} aria-label="Service request pages">
              <button
                type="button"
                className={css.secondary}
                disabled={page <= 1}
                onClick={() =>
                  updateListingSearch({
                    servicePage: page > 2 ? String(page - 1) : "",
                  })
                }
              >
                Previous
              </button>
              <span>
                Page {page} of {Math.ceil(data.total / data.pageSize)}
              </span>
              <button
                type="button"
                className={css.secondary}
                disabled={page * data.pageSize >= data.total}
                onClick={() =>
                  updateListingSearch({ servicePage: String(page + 1) })
                }
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
