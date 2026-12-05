import type { ProfileRole } from "@the-property-pillar/contracts";
export const inquiryLabels:Record<string,string> = {
  materialRfqs:"Material inquiries",serviceInquiries:"Service inquiries",
  loanInquiries:"Home loan inquiries",grievances:"Complaints",
};
export const profileMenu: Record<ProfileRole, [string, string][]> = {
  BUYER: [
    ["properties", "My properties"],
    ["savedProperties", "Saved properties"],
    ["propertyInquiries", "Enquiries"],
    ["buyerAlerts", "Alerts"],
  ],
  OWNER: [
    ["properties", "My properties"],
    ["propertyInquiries", "Enquiries"],
    ["billing", "Plans & Billing"],
  ],
  DEALER: [
    ["properties", "Properties"],
    ["propertyInquiries", "Enquiries"],
    ["billing", "Plans & Billing"],
  ],
  BUILDER: [
    ["builderProjects", "Projects"],
    ["project-inventory", "Unit inventory"],
    ["properties", "Property listings"],
    ["propertyInquiries", "Enquiries"],
    ["billing", "Plans & Billing"],
  ],
  VENDOR: [
    ["properties", "My properties"],
    ["materialProducts", "Products"],
    ["materialRfqs", "Material inquiries"],
    ["materialQuotes", "Quotes"],
    ["billing", "Plans & Billing"],
  ],
  PROFESSIONAL: [
    ["properties", "My properties"],
    ["serviceProfiles", "Services"],
    ["serviceInquiries", "Enquiries"],
    ["portfolio", "Portfolio"],
    ["billing", "Plans & Billing"],
  ],
  WHITE_COLLAR_SEEKER: [
    ["properties", "My properties"],
    ["find-jobs", "Find jobs"],
    ["jobApplications", "Applications"],
    ["saved-jobs", "Saved jobs"],
  ],
  BLUE_COLLAR_WORKER: [
    ["properties", "My properties"],
    ["serviceInquiries", "Work enquiries"],
    ["jobApplications", "Jobs / Applications"],
    ["portfolio", "Portfolio"],
  ],
};
