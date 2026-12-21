import {canApplyForJobs, jobPosterRoles, type ProfileRole} from "@the-property-pillar/contracts";
export const inquiryLabels:Record<string,string> = {
  materialRfqs:"Material inquiries",serviceInquiries:"My enquiries",propertyInquiries:"My enquiries",
  loanInquiries:"Home loan inquiries",grievances:"Complaints",
};
export const profileMenu: Record<ProfileRole, [string, string][]> = {
  BUYER: [
    ["properties", "My properties"],
    ["savedProperties", "Saved properties"],
    ["propertyInquiries", "My enquiries"],
  ],
  OWNER: [
    ["properties", "My properties"],
    ["propertyInquiries", "My enquiries"],
    ["billing", "Plans & Billing"],
  ],
  DEALER: [
    ["properties", "Properties"],
    ["propertyInquiries", "My enquiries"],
    ["billing", "Plans & Billing"],
  ],
  BUILDER: [
    ["builderProjects", "Projects"],
    ["project-inventory", "Unit inventory"],
    ["properties", "Property listings"],
    ["propertyInquiries", "My enquiries"],
    ["billing", "Plans & Billing"],
  ],
  VENDOR: [
    ["properties", "My properties"],
    ["materialProducts", "Products"],
    ["serviceInquiries", "My enquiries"],
    ["billing", "Plans & Billing"],
  ],
  PROFESSIONAL: [
    ["properties", "My properties"],
    ["serviceProfiles", "Services"],
    ["serviceInquiries", "My enquiries"],
    ["portfolio", "Portfolio"],
    ["billing", "Plans & Billing"],
  ],
  WHITE_COLLAR_SEEKER: [
    ["properties", "My properties"],
    ["serviceInquiries", "My enquiries"],
    ["find-jobs", "Find jobs"],
    ["jobApplications", "Applications"],
    ["saved-jobs", "Saved jobs"],
  ],
  BLUE_COLLAR_WORKER: [
    ["properties", "My properties"],
    ["serviceInquiries", "My enquiries"],
  ],
};

for (const [role, menu] of Object.entries(profileMenu)) {
  if (!canApplyForJobs(role) || role === "WHITE_COLLAR_SEEKER") continue;
  menu.push(["jobApplications", "Applications"], ["saved-jobs", "Saved jobs"]);
  if(jobPosterRoles.some(poster=>poster===role))menu.push(["jobs", "My jobs"]);
}
