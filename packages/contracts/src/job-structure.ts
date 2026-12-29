/** Vacancy browsing categories, distinct from user roles, services and trades.
 * Retain existing codes/IDs; positions are title suggestions, not categories. */
export const recruitmentCategories=[
 {code:"REAL_ESTATE_SALES",name:"Real estate sales and leasing",legacyNames:["Real Estate Sales"],positions:["Sales Executive","Property Consultant","Leasing Executive","Real Estate Sales Manager","Business Development Executive"]},
 {code:"CONSTRUCTION_MANAGEMENT",name:"Construction and site management",legacyNames:["Construction Management"],positions:["Site Supervisor","Construction Manager","Project Manager","Site Coordinator","Safety Supervisor"]},
 {code:"ENGINEERING",name:"Engineering",legacyNames:[],positions:["Civil Engineer","Structural Engineer","Electrical Engineer","Mechanical Engineer","MEP Engineer"]},
 {code:"ARCHITECTURE",name:"Architecture and interiors",legacyNames:["Architecture"],positions:["Architect","Interior Designer","Draftsman","3D Visualiser","Space Planner"]},
 {code:"SKILLED_TRADES",name:"Skilled trades",legacyNames:[],positions:["Electrician","Plumber","Carpenter","Mason","Painter","Welder","Technician"]},
 {code:"BUILDING_MATERIALS_PROCUREMENT",name:"Building materials and procurement",legacyNames:[],positions:["Building Material Sales Executive","Purchase Manager","Procurement Executive","Storekeeper","Warehouse Supervisor"]},
 {code:"PROPERTY_FACILITY_MANAGEMENT",name:"Property and facility management",legacyNames:[],positions:["Property Manager","Facility Manager","Maintenance Supervisor","Estate Manager"]},
 {code:"LEGAL",name:"Legal and documentation",legacyNames:["Legal"],positions:["Property Documentation Executive","Legal Assistant","Registration Coordinator"]},
] as const;
export function recruitmentCategory(code:string){return recruitmentCategories.find(row=>row.code===code);}
/** Preserve custom admin names and translated labels while improving bootstrap names. */
export function recruitmentCategoryLabel(code:string,name:string){
 const entry=recruitmentCategory(code),key=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,"");
 return entry&&[entry.code,entry.name,...entry.legacyNames].some(value=>key(value)===key(name))?entry.name:name;
}
export const jobEmploymentValues=["FULL_TIME","PART_TIME","CONTRACT","INTERNSHIP"] as const;
export const jobWorkModeValues=["ON_SITE","HYBRID","REMOTE"] as const;
export const jobEmploymentChoices=jobEmploymentValues.map((value,index)=>({value,label:["Full-time","Part-time","Contract","Internship"][index]!}));
export const jobWorkModeChoices=jobWorkModeValues.map((value,index)=>({value,label:["On-site","Hybrid","Remote"][index]!}));
const key=(value:unknown)=>typeof value==="string"?value.toUpperCase().replace(/[^A-Z]/g,""):"";
export function jobEmploymentLabel(value:unknown){return jobEmploymentChoices.find(row=>key(row.value)===key(value))?.label??"";}
export function jobWorkModeLabel(value:unknown){return jobWorkModeChoices.find(row=>key(row.value)===key(value))?.label??"";}
