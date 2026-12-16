export const inquiryStatuses = [
  "PENDING", "OPEN", "CONTACTED", "IN_PROGRESS", "NEGOTIATING", "ACCEPTED",
  "SOLD", "RENTED", "REJECTED", "CANCELLED", "CLOSED", "SPAM", "ARCHIVED",
] as const;

export const completedInquiryStatuses = ["ACCEPTED", "SOLD", "RENTED"] as const;
