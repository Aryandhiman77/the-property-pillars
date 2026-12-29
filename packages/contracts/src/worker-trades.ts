/** Browsing groups over stable TRADE masters. Codes retain existing classifications. */
export const workerTradeGroups=[
 {code:"CIVIL",name:"Civil workers",services:[{name:"Mason",code:"MASON"},{name:"Construction Labour",code:"CONSTRUCTION_LABOUR"},{name:"Helper",code:"HELPER"},{name:"Shuttering Carpenter",code:"SHUTTERING_CARPENTER"},{name:"Bar Bender",code:"REBAR_BAR_BENDING_WORKER"},{name:"Concrete Worker",code:"CONCRETE_WORKER"}]},
 {code:"PLUMBING",name:"Plumbing",services:[{name:"Plumber",code:"PLUMBER"},{name:"Pipe Fitter",code:"PIPE_FITTER"},{name:"Drainage Worker",code:"DRAINAGE_SEWER_TECHNICIAN"},{name:"Sanitary Installer",code:"SANITARY_FITTINGS_INSTALLER"}]},
 {code:"ELECTRICAL",name:"Electrical",services:[{name:"Electrician",code:"ELECTRICIAN"},{name:"Wiring Technician",code:"WIRING_TECHNICIAN"},{name:"Inverter Technician",code:"INVERTER_BATTERY_TECHNICIAN"},{name:"Solar Installer",code:"SOLAR_PANEL_INSTALLER"}]},
 {code:"WOODWORK",name:"Woodwork",services:[{name:"Carpenter",code:"CARPENTER"},{name:"Furniture Maker",code:"FURNITURE_MAKER"},{name:"Modular Kitchen Installer",code:"MODULAR_KITCHEN_INSTALLER"},{name:"Wood Polish Worker",code:"WOOD_POLISHER"}]},
 {code:"PAINTING",name:"Painting",services:[{name:"Painter",code:"PAINTER"},{name:"Wall Putty Worker",code:"WALL_PUTTY_WORKER"},{name:"Texture Painter",code:"TEXTURE_PAINTER"},{name:"Spray Painter",code:"SPRAY_PAINTER"}]},
 {code:"FLOORING",name:"Flooring",services:[{name:"Tile Installer",code:"TILE_INSTALLER"},{name:"Marble Installer",code:"MARBLE_INSTALLER"},{name:"Granite Installer",code:"GRANITE_INSTALLER"},{name:"Wooden Flooring Installer",code:"WOODEN_FLOORING_INSTALLER"}]},
 {code:"METALWORK",name:"Metalwork",services:[{name:"Welder",code:"WELDER"},{name:"Fabricator",code:"FABRICATOR"},{name:"Grill Maker",code:"GRILL_MAKER"},{name:"Aluminium Worker",code:"ALUMINIUM_WORKER"}]},
 {code:"CEILING_GLASS",name:"Ceiling and glass",services:[{name:"POP Worker",code:"POP_GYPSUM_WORKER"},{name:"False Ceiling Installer",code:"FALSE_CEILING_INSTALLER"},{name:"Glass Fitter",code:"GLASS_INSTALLER_GLAZIER"},{name:"UPVC Installer",code:"UPVC_DOOR_WINDOW_INSTALLER"}]},
 {code:"TECHNICAL_INSTALLATION",name:"Technical installation",services:[{name:"AC Technician",code:"AC_HVAC_TECHNICIAN"},{name:"CCTV and Security System Installer",code:"CCTV_SECURITY_SYSTEM_INSTALLER"},{name:"Lift Technician",code:"LIFT_ELEVATOR_TECHNICIAN"},{name:"Equipment Technician",code:"EQUIPMENT_TECHNICIAN"}]},
 {code:"MAINTENANCE",name:"Maintenance",services:[{name:"Waterproofing Worker",code:"WATERPROOFING_WORKER"},{name:"Cleaning Worker",code:"CLEANING_WORKER"},{name:"Pest Control Technician",code:"PEST_CONTROL_TECHNICIAN"},{name:"Gardener",code:"GARDENER"}]},
] as const;
export const recommendedWorkerTrades=workerTradeGroups.flatMap(group=>group.services.map(service=>({...service,group:group.code})));
const key=(value:string)=>value.trim().toUpperCase().replace(/[^\p{L}\p{N}]+/gu,"_").replace(/_$/,"");
/** Exact known names/codes only. Combined legacy trades remain combined. */
export function workerTradeGroup(value:string){return workerTradeGroups.find(group=>group.services.some(service=>service.code===key(value)||key(service.name)===key(value)));}
export function workerTradeAliases(code:string){const service=recommendedWorkerTrades.find(row=>row.code===code);return service?[service.name]:[];}
export const workerRateBases=["Hourly","Daily","Weekly","Per Job","Contract","Service"] as const;
export type WorkerRateBasis=typeof workerRateBases[number];
export const workerPrimaryRateTypes=[...workerRateBases,"Negotiable"] as const;
export function workerRateBasis(value:unknown):WorkerRateBasis|undefined{return workerRateBases.find(basis=>typeof value==="string"&&basis.toLowerCase()===value.trim().toLowerCase());}
export type WorkerRate={basis:WorkerRateBasis;amount:number;currency:string};
export function workerRates(value:unknown):WorkerRate[]{return Array.isArray(value)?value.flatMap(row=>{if(!row||typeof row!=="object")return [];const basis=workerRateBasis(row.basis);return basis&&typeof row.amount==="number"&&Number.isFinite(row.amount)&&row.amount>0&&typeof row.currency==="string"&&/^[A-Z]{3}$/.test(row.currency)?[{basis,amount:row.amount,currency:row.currency}]:[];}):[];}
export const workerAvailabilityChoices=["Available Now","By appointment","Busy"] as const;
