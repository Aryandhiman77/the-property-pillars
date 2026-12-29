// Historical enquiry identifiers remain readable. Only verified, supported products
// belong in the active list; a lender's public product page is not a partnership.
export const loanEnquiryTypes = ["HOME_LOAN", "PLOT_LOAN", "CONSTRUCTION_LOAN", "BALANCE_TRANSFER"] as const;
export const activeLoanEnquiryTypes = ["HOME_LOAN"] as const;
export const loanEnquiryLabels: Record<typeof loanEnquiryTypes[number], string> = {
  HOME_LOAN: "Home loan", PLOT_LOAN: "Plot loan", CONSTRUCTION_LOAN: "Construction loan", BALANCE_TRANSFER: "Balance transfer",
};
export function loanEnquiryOptions(savedType?: string) {
  const options: {value: string; label: string}[] = activeLoanEnquiryTypes.map(value => ({value, label: loanEnquiryLabels[value]}));
  const historical = loanEnquiryTypes.find(value => value === savedType);
  if (historical && !options.some(option => option.value === historical)) options.push({value: historical, label: loanEnquiryLabels[historical] + " (saved enquiry)"});
  return options;
}
