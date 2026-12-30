import {roleSections, type ProfileRole} from "@the-property-pillar/contracts";

export function profileSteps(role: ProfileRole) {
  const sections = roleSections[role];
  const personal = sections.find(section => ["Personal", "Contact person", "Account"].includes(section.title));
  return [{title: "Account", section: personal}, ...sections.filter(section => section !== personal).map(section => ({title: section.title, section}))];
}

const accountFields: Record<string, string> = {
  fullName: "name", name: "name", email: "email", phone: "phone",
  logoUrl: "logoUrl", aboutMe: "aboutMe", location: "location",
};

export function profileFieldId(key: string) {
  return Object.hasOwn(accountFields, key) ? "account-field-" + accountFields[key] : "profile-field-" + key;
}

export function completionTarget(role: ProfileRole, group: string, label: string) {
  const steps = profileSteps(role);
  const step = steps.findIndex(item => item.title === group || item.section?.title === group);
  if (step < 0) return undefined;
  const accountLabels: Record<string, string> = {"Full name": "fullName", "Mobile number": "phone", "Verified mobile number": "phone", Email: "email", "Email address": "email", "Verified email address": "email", "Account photo": "logoUrl", "My addresses":"location"};
  const legacyWorkerKey = role === "BLUE_COLLAR_WORKER" && group === "Account" && label === "Work purpose" ? "trade" : undefined;
  const key = group === "Account" && accountLabels[label] || legacyWorkerKey || steps[step].section?.fields.find(field => field.label === label)?.key;
  return key ? {step, id: profileFieldId(key)} : undefined;
}

export function focusProfileField(id: string) {
  // Currency/rate type share one control row. A worker's Maps link is hidden
  // outside edit mode, so its address/location action is the visible target.
  const alternatives: Record<string, string[]> = {
    "profile-field-currency": ["profile-field-rate"],
    "profile-field-rateType": ["profile-field-rate"],
    "profile-field-googleMapsUrl": ["profile-field-workerAddress"],
    "profile-field-workerAddress": ["profile-field-googleMapsUrl"],
  };
  const field = [id, ...(alternatives[id] ?? [])].map(key => document.getElementById(key))
    .find(element => element && element.getClientRects().length > 0);
  if (!field) return false;
  const preferred = id === "profile-field-rateType" ? 'select[aria-label="Rate type"]' : '[aria-invalid="true"]:not(:disabled)';
  const visibleControl=(selector:string)=>[...field.querySelectorAll<HTMLElement>(selector)].find(element=>element.getClientRects().length>0);
  const control=visibleControl(preferred)
    ?? visibleControl('input:not([type="hidden"]):not(:disabled),textarea:not(:disabled)')
    ?? visibleControl('select:not(:disabled),[role="combobox"]:not(:disabled)')
    ?? visibleControl('button:not(:disabled):not([aria-label^="About "]),[tabindex="0"]:not(:disabled)');
  if (!control) field.tabIndex = -1;
  (control ?? field).focus({preventScroll: true});
  field.scrollIntoView({block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
  return true;
}
