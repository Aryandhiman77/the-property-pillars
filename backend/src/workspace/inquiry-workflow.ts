import {inquiryStatuses} from "@the-property-pillar/contracts";

// Existing records keep their stored status and can enter the common workflow.
const legacyStatuses = ["NEW", "ROUTED", "QUALIFIED", "APPROVED", "WON", "LOST", "SITE_VISIT_SCHEDULED"];
const active = ["PENDING", "OPEN", "CONTACTED", "IN_PROGRESS", "NEGOTIATING", ...legacyStatuses];
const progress = ["OPEN", "CONTACTED", "IN_PROGRESS", "NEGOTIATING", "ACCEPTED", "SOLD", "RENTED", "REJECTED", "CANCELLED", "CLOSED", "SPAM", "ARCHIVED"];
export const inquiryWorkflow = {
  initialStatus: "PENDING",
  statuses: [...inquiryStatuses],
  // Only the recipient/admin can confirm a completed transaction.
  ownerTransitions: Object.fromEntries(active.map(status => [status, ["CANCELLED", "CLOSED", "ARCHIVED"]])),
  targetTransitions: {
    ...Object.fromEntries(active.map(status => [status, progress.filter(next => next !== status)])),
    ACCEPTED: ["SOLD", "RENTED"],
    CLOSED: ["OPEN", "ARCHIVED"],
    REJECTED: ["OPEN", "ARCHIVED"],
    CANCELLED: ["OPEN", "ARCHIVED"],
    SPAM: ["OPEN", "ARCHIVED"],
  },
  adminTransitions: Object.fromEntries([...inquiryStatuses, ...legacyStatuses].map(status => [status, inquiryStatuses.filter(next => next !== status)])),
};
