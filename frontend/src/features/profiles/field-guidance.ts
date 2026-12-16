import type {ProfileField} from "@the-property-pillar/contracts";

const examples:Record<string,string>={
  serviceFocus:"e.g. Residential & Commercial, Luxury Residential, Commercial & Retail",
  workerAddress:"House or building number, street, locality and city",
  brandName:"e.g. Skyline Homes",legalName:"e.g. Skyline Developers Private Limited",businessName:"e.g. City Building Supplies",
  agencyName:"e.g. City Property Advisors",contactName:"Enter the contact person's full name",representative:"Enter the representative's full name",
  designation:"e.g. Sales manager",about:"Describe your business, services and experience",bio:"Tell customers about your skills and experience",
  postalCode:"e.g. 134109",localityText:"e.g. Sector 3",address:"Enter the complete street address",
  googleMapsUrl:"https://maps.google.com/…",website:"https://www.yourcompany.com",
  reraNumber:"Enter the registration number on your RERA certificate",reraAuthority:"e.g. Haryana RERA",
  taxReference:"Enter your GSTIN or tax registration number",companyReference:"e.g. your CIN, LLPIN or equivalent company registration number",
  facebookUrl:"https://www.facebook.com/yourpage",instagramUrl:"https://www.instagram.com/yourprofile",
  linkedinUrl:"https://www.linkedin.com/company/yourcompany",youtubeUrl:"https://www.youtube.com/@yourchannel",
  establishedYear:"e.g. 2010",completedProjects:"e.g. 12",ongoingProjects:"e.g. 3",teamSize:"e.g. 10",
  experienceYears:"e.g. 5",hourlyRate:"e.g. 500",dailyRate:"e.g. 1500",minimumOrder:"e.g. 10",
  yearsExperience:"e.g. 5",projectsCompleted:"e.g. 20",practiceName:"e.g. Skyline Architecture Studio",
  institution:"e.g. School of Planning and Architecture",specialization:"e.g. Structural engineering",type:"Enter the certificate or licence name",authority:"Enter the issuing organisation",number:"Enter your certificate or licence number",
  otherCategories:"e.g. Reclaimed timber, landscaping materials",otherBrands:"e.g. Your local or own-label brands",
};
const explanations:Record<string,string>={
  workerAddress:"Your selected pin can suggest a nearby address. Check it and add or correct your house number, street and landmark. Editing this address does not move the map pin.",
  brandName:"Enter the name customers recognise. This is your builder name on your public profile.",
  legalName:"Enter the company's full registered name exactly as it appears on its incorporation or registration documents.",
  googleMapsUrl:"Open your registered office in Google Maps, choose Share, copy the link and paste it here. The map on your profile uses this link; you do not need to enter coordinates.",
  reraNumber:"Enter your builder or developer registration number from your RERA certificate. Use the company registration, rather than an individual project number.",
  reraAuthority:"Enter the name of the authority that issued your RERA registration.",
  taxReference:"Enter your business GSTIN, or the equivalent tax registration number for your country.",
  companyReference:"Enter the official company registration identifier shown on your registration document.",
  postalCode:"Enter the PIN or postal code for your registered office.",
  localityText:"Enter the sector, neighbourhood or area where your registered office is located, for example Sector 3. You can type it directly; selecting a suggestion is not required.",
  address:"Enter the complete business address, including shop or building number, street, locality and city. Check these details after using your location.",
  otherCategories:"Enter the material categories you supply that are not listed. Separate multiple categories with commas.",
  otherBrands:"Enter the brands you supply that are not listed, separated by commas. Include your own brand name if applicable.",
};
export function profileGuidance(field:ProfileField){
  if(field.key==="serviceFocus")return {placeholder:examples.serviceFocus,help:"Describe your main service specialization. This appears on your public professional card."};
  if(field.key==="reraNumber"&&field.label==="RERA registration number")return {placeholder:"e.g. HRERA-PKL-REA-1234-2025",help:"Enter your professional or agent registration number as printed on your RERA registration. Required only if you are RERA registered."};
  if(field.key==="localityText"&&field.label.includes("served"))return {placeholder:"e.g. Sector 7, Model Town, Industrial Area",help:"Enter the neighbourhoods, sectors or areas where you offer services. Separate multiple areas with commas."};
  if(field.key==="googleMapsUrl")return {placeholder:"Paste your Google Maps place or share link",help:"Paste your Google Maps link, or use your device location to generate a map pin. Check the pin before saving."};
  const fallback=field.kind==="email"?"name@company.com":field.kind==="url"?"https://…":field.kind==="phone"?"Enter "+field.label.toLowerCase():
    ["integer","number","years","months"].includes(field.kind)?"e.g. 5":field.kind==="long"?"Describe your "+field.label.toLowerCase():"Enter "+field.label.toLowerCase();
  const textField=!field.master&&["text","long","url","email","phone","number","integer","years","months","year"].includes(field.kind);
  return {placeholder:examples[field.key]??fallback,help:textField?explanations[field.key]:undefined};
}
