import { Check } from "lucide-react";
import type { SkilledService } from "@the-property-pillar/contracts";
import styles from "./worker-service-workspace.module.css";

export const serviceTime = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));

export function ServiceProgress({ service: s }: { service: SkilledService }) {
  const stages = [
    { label: "Request submitted", at: s.createdAt },
    { label: "Accepted", at: s.acceptedAt },
    { label: "On the way", at: s.enRouteAt },
    { label: "Arrived", at: s.arrivedAt },
    { label: "Completed", at: s.completedAt },
  ];
  return (
    <ol className={styles.progress} aria-label="Service progress">
      {stages.map((stage) => (
        <li key={stage.label} data-done={Boolean(stage.at)}>
          <span className={styles.stepDot}>
            {stage.at && <Check size={17} />}
          </span>
          <span>
            {stage.label}
            {stage.at && (
              <time dateTime={stage.at}>{serviceTime(stage.at)}</time>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
