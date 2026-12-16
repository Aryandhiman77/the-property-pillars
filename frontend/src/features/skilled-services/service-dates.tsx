import type { SkilledService } from "@the-property-pillar/contracts";
import { serviceDate } from "./service-detail";
import css from "./services.module.css";
export function ServiceDates({
  service: s,
  serverNow,
}: {
  service: SkilledService;
  serverNow: number;
}) {
  const dates = [
    ["Requested", s.createdAt],
    ["Accepted", s.acceptedAt],
    ["Journey started", s.enRouteAt],
    ["Arrived", s.arrivedAt],
    ["Completed", s.completedAt],
    ["Cancelled", s.cancellation?.at],
    ["Rejected", s.rejectedAt],
  ].filter((pair): pair is [string, string] => !!pair[1]);
  const pendingMinutes = Math.max(
    0,
    Math.floor((serverNow - new Date(s.createdAt).valueOf()) / 60000),
  );
  return (
    <div className={css.stack} style={{ gap: 6 }}>
      {dates.map(([label, value]) => (
        <div key={label} className={css.small}>
          <strong>{label}: </strong>
          <time dateTime={value}>{serviceDate(value)}</time>
        </div>
      ))}
      {s.status === "PENDING" && (
        <p className={css.notice}>
          Waiting for Acceptance ·{" "}
          {pendingMinutes < 1
            ? "Less than a minute"
            : pendingMinutes < 60
              ? pendingMinutes + " minutes"
              : Math.floor(pendingMinutes / 60) +
                " hours " +
                (pendingMinutes % 60) +
                " minutes"}
        </p>
      )}
      {s.status === "ARRIVED" && (
        <p className={css.notice}>Worker arrived · Awaiting OTP completion</p>
      )}
      {s.cancellation && (
        <p className={css.small}>
          Cancelled by {s.cancellation.by}: {s.cancellation.reason}
        </p>
      )}
      {s.rejectionReason && (
        <p className={css.small}>Reason: {s.rejectionReason}</p>
      )}
      {s.completedAt && s.acceptedAt && (
        <p className={css.small}>
          Accepted-to-completion time:{" "}
          {Math.max(
            0,
            Math.floor(
              (new Date(s.completedAt).valueOf() -
                new Date(s.acceptedAt).valueOf()) /
                60000,
            ),
          )}{" "}
          minutes
        </p>
      )}
    </div>
  );
}
