/** Browsing projection over existing service-level master IDs. No reparenting or text inference. */
export const professionalServiceGroups = [
  {code:"ARCHITECTURE_PLANNING",name:"Architecture and Planning",services:["Architect","Landscape Architect","Town Planner","Building Planner","3D Visualisation Designer"],legacy:[]},
  {code:"ENGINEERING_SURVEY",name:"Engineering and Survey",services:["Civil Engineer","Structural Engineer","Electrical Engineer","Mechanical Engineer","MEP Consultant","Land Surveyor","Quantity Surveyor","Property Valuer","Building Inspector"],legacy:["Surveyor"]},
  {code:"INTERIOR_DESIGN",name:"Interior Design",services:["Residential Interior Designer","Commercial Interior Designer","Modular Kitchen Designer","Furniture Designer","Space Planner","False Ceiling Designer"],legacy:["Interior Designer"]},
  {code:"CONSTRUCTION_CONTRACTING",name:"Construction and Contracting",services:["Building Contractor","Civil Contractor","Turnkey Contractor","Labour Contractor","Construction Project Manager"],legacy:["Contractor","Fabrication Specialist"]},
  {code:"RENOVATION_REMODELLING",name:"Renovation and Remodelling",services:["Home Renovation","Office Renovation","Kitchen Renovation","Bathroom Renovation","Waterproofing Services","Structural Repair"],legacy:[]},
  {code:"LEGAL_DOCUMENTATION",name:"Legal and Documentation",services:["Property Lawyer","Title Review","Property Documentation","Agreement Drafting","Registration Assistance"],legacy:["Document Writer"]},
  {code:"PROPERTY_MANAGEMENT",name:"Property Management",services:["Rental Management","Tenant Coordination","Maintenance Management","Facility Management","NRI Property Management"],legacy:[]},
  {code:"HOME_MAINTENANCE",name:"Home Maintenance",services:["Pest Control","Deep Cleaning","Plumbing Repair","Electrical Repair","AC Servicing","Appliance Repair","Gardening"],legacy:[]},
  {code:"MOVING_SERVICES",name:"Moving Services",services:["Packers and Movers","Local Shifting","Office Shifting","Storage Services"],legacy:[]},
  {code:"DESIGN_ADVISORY",name:"Design Advisory",services:["Vastu Consultant","Property Design Consultant"],legacy:[]},
] as const;
export type ProfessionalServiceGroup = typeof professionalServiceGroups[number]["code"];
const serviceKey=(value:string)=>value.trim().toUpperCase().replace(/[^\p{L}\p{N}]+/gu,"_").replace(/_$/,"");
export function professionalServiceGroup(value:string){
  return professionalServiceGroups.find(group=>[...group.services,...group.legacy].some(name=>serviceKey(name)===serviceKey(value)));
}
export const recommendedProfessionalServices=professionalServiceGroups.flatMap(group=>group.services.map(name=>({name,code:serviceKey(name),group:group.code})));
export const professionalOfferPricing=["ON_REQUEST","FIXED","STARTING_FROM","RANGE"] as const;
export const professionalOfferAvailability=["Available","Busy","By appointment"] as const;
