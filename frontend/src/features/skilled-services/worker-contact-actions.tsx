"use client";
import Link from "next/link";
import { Phone, Eye } from "lucide-react";
import { useEffect, useState } from "react";
import {
  useWorkerContact,
  workerServiceHref,
  type ContactWorker,
} from "./worker-contact-context";
import { serviceLabel, serviceDate } from "./service-display";
import css from "../marketplace/worker-card.module.css";

export function WorkerContactActions({
  worker,
  hasPhone,
  masked,
  part = "all",
}: {
  worker: ContactWorker;
  hasPhone: boolean;
  masked?: string;
  part?: "phone" | "buttons" | "all";
}) {
  const { state, phone, eligible, start, directRequest } = useWorkerContact(
    worker.id,
  );
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!state?.eta || part === "phone") return;
    const offset = state.eta.serverTimestamp - Date.now();
    setNow(Date.now() + offset);
    const timer = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(timer);
  }, [state?.eta, part]);
  const estimate =
    state?.eta && now < state.eta.freshUntil ? state.eta : undefined;
  const active =
      state &&
      ["PENDING", "ACCEPTED", "EN_ROUTE", "ARRIVED"].includes(state.status)&&!state.contactOnly,
    terminal =
      state && ["COMPLETED", "CANCELLED", "REJECTED"].includes(state.status);
  const primary =
    state?.contactOnly ? "Complete request" : state?.status === "PENDING"
      ? "Requested"
      : active
        ? state.trackingAvailable
          ? "Track Service"
          : "View Service"
        : terminal
          ? "Hire Again"
          : directRequest
            ? "Request"
            : "Hire / Contact";
  return (
    <>
      {part !== "buttons" && hasPhone && (
        <div className={css.phone}>
          <Phone size={12} aria-hidden="true" />
          <span>{phone ?? masked ?? "Number available"}</span>
          {!phone && (
            <button
              type="button"
              disabled={!eligible}
              onClick={() => start?.(worker, "SHOW_NUMBER")}
              aria-label={`Show ${worker.name} phone number`}
            >
              <Eye size={12} aria-hidden="true" />
              Show
            </button>
          )}
        </div>
      )}
      {part !== "phone" && (
        <div className={css.contactArea}>
          {state && (
            <div className={css.requestState} data-status={state.status}>
              <strong>{serviceLabel(state.status)}</strong>
              <span>
                {state.status === "PENDING"
                  ? "Waiting for acceptance · " + serviceDate(state.createdAt)
                  : state.acceptedAt
                    ? serviceDate(state.acceptedAt)
                    : state.reviewSubmitted
                      ? "Review Submitted"
                      : ""}
              </span>
            </div>
          )}
          {estimate && (
            <small className={css.rating}>
              {estimate.arrivalAt > now
                ? `Estimated arrival in ${Math.ceil((estimate.arrivalAt - now) / 60000)} min`
                : "Updating arrival estimate"}{" "}
              · {(estimate.distanceMeters / 1000).toFixed(1)} km by road
            </small>
          )}
          <div className={css.actions}>
            {hasPhone && (
              <button
                className={css.call}
                type="button"
                disabled={!eligible}
                onClick={() => start?.(worker, "CALL")}
                aria-label={`Call ${worker.name}`}
              >
                <Phone size={14} />
                <span>Call</span>
              </button>
            )}
            {active ? (
              <Link
                className={css.hire}
                href={workerServiceHref(worker.locale, state.id)}
              >
                {primary}
              </Link>
            ) : (
              <button
                className={css.hire}
                type="button"
                disabled={!eligible}
                title={
                  !eligible
                    ? "Use an eligible customer account to request a service."
                    : undefined
                }
                onClick={() => start?.(worker, "HIRE")}
              >
                {primary}
              </button>
            )}
          </div>
          {directRequest && !active && (
            <small>
              Request and contact actions use your profile contact details and
              service location.
            </small>
          )}
        </div>
      )}
    </>
  );
}
