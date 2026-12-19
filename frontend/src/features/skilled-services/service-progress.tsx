import { Check } from "lucide-react";
import type { SkilledService } from "@the-property-pillar/contracts";
import styles from "./worker-service-workspace.module.css";
import {serviceDate} from "./service-display";

export const serviceTime = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));

export function ServiceProgress({ service: s, variant="bar" }: { service: SkilledService; variant?:"bar"|"timeline" }) {
  const stages = [
    { label: "Request submitted", at: s.createdAt },
    { label: "Accepted", at: s.acceptedAt },
    { label: "On the way", at: s.enRouteAt },
    { label: "Arrived", at: s.arrivedAt },
    { label: "Completed", at: s.completedAt },
  ];
  const current=Math.max(["PENDING","ACCEPTED","EN_ROUTE","ARRIVED","COMPLETED"].indexOf(s.status),...stages.map((stage,index)=>stage.at?index:-1));
  return (
    <ol className={`${styles.progress} ${variant==="timeline"?styles.verticalProgress:""}`} aria-label="Service progress">
      {stages.map((stage,index) => (
        <li key={stage.label} data-done={index<=current} data-connected={index<current||variant==="timeline"&&s.status==="PENDING"&&index===0} data-awaiting={variant==="timeline"&&s.status==="PENDING"&&index===1||undefined} aria-current={index===current?"step":undefined}>
          <span className={styles.stepDot}>
            {index<=current && <Check size={17} />}
          </span>
          <span>
            {variant==="timeline"?index===1?(s.status==="PENDING"?"Awaiting acceptance":"Request accepted"):index===2?"Worker on the way":index===3?"Worker arrived":index===4?"Service completed":stage.label:stage.label}
            {stage.at && (
              <time dateTime={stage.at}>{variant==="timeline"?serviceDate(stage.at):serviceTime(stage.at)}</time>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
