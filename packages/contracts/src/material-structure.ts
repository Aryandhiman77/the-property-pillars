/** Browsing projections over stable material category IDs. These are not new
 * category rows and must never reclassify products by their title. */
export const materialBrowseGroups = [
 {code:"CIVIL_CONCRETE",label:"Civil and concrete",categories:["CEMENT","SAND","AGGREGATE","READY_MIX_CONCRETE","PRECAST_PRODUCTS","FLY_ASH","LIME","PLASTERS_MORTARS"]},
 {code:"MASONRY_PAVING",label:"Masonry and paving",categories:["BRICKS","BLOCKS","BRICKS_BLOCKS","PAVERS_KERBSTONES"]},
 {code:"STEEL_METALS",label:"Steel and metals",categories:["TMT_STEEL","STRUCTURAL_STEEL","STEEL_PIPES","METAL_SHEETS"]},
 {code:"ROADS_SITE",label:"Roads and site works",categories:["BITUMEN","GEOTEXTILES","FENCING_GATES_RAILINGS"]},
 {code:"CHEMICALS_COATINGS",label:"Chemicals and coatings",categories:["PAINT","PAINTS","WALL_PUTTY","ADHESIVES","WATERPROOFING","CONSTRUCTION_CHEMICALS"]},
 {code:"STONE_FLOORING",label:"Stone and flooring",categories:["TILES","MARBLE","GRANITE","NATURAL_STONE","WOOD_VINYL_FLOORING"]},
 {code:"WOOD_BOARDS",label:"Wood and boards",categories:["TIMBER","PLYWOOD_BOARDS","LAMINATES_VENEERS"]},
 {code:"DOORS_WINDOWS_GLASS",label:"Doors, windows and glass",categories:["DOORS","WINDOWS","DOORS_WINDOWS","GLASS"]},
 {code:"WALLS_CEILINGS_ROOFING",label:"Walls, ceilings and roofing",categories:["CLADDING_PANELS","FALSE_CEILINGS","GYPSUM_DRYWALL","ROOFING","INSULATION"]},
 {code:"WATER_SANITATION",label:"Water and sanitation",categories:["PLUMBING","PUMPS","WATER_TANKS","SANITARYWARE","KITCHEN_ESSENTIALS"]},
 {code:"ELECTRICAL_MECHANICAL",label:"Electrical and mechanical",categories:["ELECTRICAL","ELECTRICALS","LIGHTING","SOLAR_PRODUCTS","HVAC_VENTILATION"]},
 {code:"TOOLS_SAFETY",label:"Tools and safety",categories:["HARDWARE","TOOLS_FASTENERS","SAFETY_EQUIPMENT"]},
] as const;
export type MaterialBrowseGroup = typeof materialBrowseGroups[number]["code"];
export const materialBrowseGroupCodes=materialBrowseGroups.map(group=>group.code) as [MaterialBrowseGroup,...MaterialBrowseGroup[]];
export function materialGroupForCategory(code:string,override?:string):MaterialBrowseGroup|undefined {
 if(override&&materialBrowseGroupCodes.some(value=>value===override))return override as MaterialBrowseGroup;
 return materialBrowseGroups.find(group=>(group.categories as readonly string[]).includes(code.toUpperCase()))?.code;
}
/** Ambiguous mixed/general labels stay outside the twelve groups until reviewed. */
export const materialCategoriesNeedingReview=["FABRICATION_MATERIALS","OTHER"] as const;
export function materialGroupLabel(code:string){return materialBrowseGroups.find(group=>group.code===code)?.label??code;}
