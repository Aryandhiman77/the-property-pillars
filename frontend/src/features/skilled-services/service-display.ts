import type {SkilledService} from "@the-property-pillar/contracts";
export const canCancelService=(service:SkilledService)=>service.permissions.cancel&&["ACCEPTED","EN_ROUTE","ARRIVED"].includes(service.status);
export const serviceLabel = (status: string) =>
  status === "EN_ROUTE"
    ? "On the Way"
    : status
        .toLowerCase()
        .replaceAll("_", " ")
        .replace(/^./, (letter) => letter.toUpperCase());
export const serviceDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
