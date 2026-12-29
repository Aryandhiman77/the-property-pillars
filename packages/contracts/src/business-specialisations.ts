export type BusinessProfileRole = "DEALER" | "BUILDER";

/** Profile attributes, deliberately separate from property categories and user roles.
 * The first value is the browsing label; remaining values are accepted saved aliases.
 */
export const businessSpecialisations: Record<BusinessProfileRole, readonly (readonly string[])[]> = {
  DEALER: [
    ["Residential Sales", "Residential Sale"],
    ["Residential Rentals", "Residential Rent"],
    ["Commercial Sales", "Commercial Sale"],
    ["Commercial Leasing", "Commercial Lease"],
    ["Industrial Property", "Industrial"],
    ["Plots and Land", "Plots/Land"],
    ["Luxury Property", "Luxury"],
    ["New Project Sales", "New Projects"],
    ["Resale"], ["Investment"],
  ],
  BUILDER: [
    ["Residential Development", "Residential"],
    ["Commercial Development", "Commercial"],
    ["Industrial Development", "Industrial"],
    ["Township Development"],
    ["Plotted Development"],
    ["Mixed-use Development", "Mixed Use"],
    ["Retail"], ["Hospitality"], ["Other"],
  ],
};
const key = (value: string) => value.trim().toLocaleLowerCase().replace(/[\s_-]+/g, " ");
export function businessSpecialisationLabel(role: BusinessProfileRole, value: string): string {
  return businessSpecialisations[role].find(group => group.some(alias => key(alias) === key(value)))?.[0] ?? value.trim();
}
export function businessSpecialisationLabels(role: BusinessProfileRole, values: readonly string[]): string[] {
  return [...new Set(values.map(value => businessSpecialisationLabel(role, value)).filter(Boolean))];
}
export function businessSpecialisationValues(role: BusinessProfileRole): string[] {
  return businessSpecialisations[role].flatMap(group => [...group]);
}
/** Render one choice per meaning while keeping an existing saved alias untouched. */
export function businessSpecialisationChoices(role: BusinessProfileRole, saved: readonly string[] = []) {
  const labels = businessSpecialisationLabels(role, [...businessSpecialisations[role].map(group => group[0]!), ...saved]);
  return labels.map(label => ({label, value: saved.find(value => businessSpecialisationLabel(role, value) === label) ?? label}));
}
