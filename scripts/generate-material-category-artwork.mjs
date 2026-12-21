import {mkdir,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {createRequire} from "node:module";
import {materialCategories,materialCategoryImage} from "../packages/contracts/src/index.ts";
const require=createRequire(import.meta.url),sharp=require("sharp"),React=require("react"),{renderToStaticMarkup}=require("react-dom/server"),icons=require("lucide-react");
const root=resolve(import.meta.dirname,".."),directory=join(root,"frontend/public/images/material-categories");
await mkdir(directory,{recursive:true});
const photos={CEMENT:"cement",TMT_STEEL:"steel",BRICKS_BLOCKS:"bricks",TILES:"tiles",PAINTS:"paints",ELECTRICALS:"electrical"};
const artwork={
 READY_MIX_CONCRETE:"Truck",STRUCTURAL_STEEL:"Construction",METAL_SHEETS:"Layers",STEEL_PIPES:"Cylinder",
 SAND:"Mountain",AGGREGATE:"MountainSnow",FLY_ASH:"FlaskConical",LIME:"PaintBucket",MARBLE:"Square",GRANITE:"Gem",
 NATURAL_STONE:"MountainSnow",WOOD_VINYL_FLOORING:"PanelsTopLeft",WALL_PUTTY:"PaintRoller",PLASTERS_MORTARS:"BrickWall",
 GYPSUM_DRYWALL:"PanelTop",FALSE_CEILINGS:"PanelsTopLeft",CLADDING_PANELS:"Columns3",PLUMBING:"Wrench",SANITARYWARE:"Bath",
 WATER_TANKS:"Cylinder",PUMPS:"Cog",LIGHTING:"Lightbulb",SOLAR_PRODUCTS:"Sun",HVAC_VENTILATION:"Fan",PLYWOOD_BOARDS:"Layers",
 TIMBER:"Logs",LAMINATES_VENEERS:"PanelsTopLeft",GLASS:"PanelTop",DOORS_WINDOWS:"DoorOpen",HARDWARE:"KeyRound",ROOFING:"House",
 FABRICATION_MATERIALS:"Wrench",TOOLS_FASTENERS:"Hammer",FENCING_GATES_RAILINGS:"Fence",PAVERS_KERBSTONES:"Grid2X2",
 BITUMEN:"Route",GEOTEXTILES:"Grid3X3",PRECAST_PRODUCTS:"Blocks",SAFETY_EQUIPMENT:"HardHat",KITCHEN_ESSENTIALS:"CookingPot",
 INSULATION:"Layers2",CONSTRUCTION_CHEMICALS:"FlaskConical",ADHESIVES:"Paintbrush",WATERPROOFING:"Droplets",OTHER:"Package"
};
const manifest=[];
for(const [index,category] of materialCategories.entries()){
 const destination=join(root,"frontend/public",materialCategoryImage(category.value));
 const photo=photos[category.value];
 if(photo)await sharp(join(directory,photo+".webp")).resize(512,384,{fit:"contain",background:{r:255,g:255,b:255,alpha:0}}).png().toFile(destination);
 else{
  const Icon=icons[artwork[category.value]]||icons.Package;
  const colors=["#1b6371","#41725e","#9a7235","#506c80"],stroke=colors[index%colors.length];
  const icon=renderToStaticMarkup(React.createElement(Icon,{size:230,color:stroke,strokeWidth:1.35,fill:"#f1f5ef"})).replace("<svg","<svg x=\"141\" y=\"60\"");
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384" viewBox="0 0 512 384"><defs><radialGradient id="paper"><stop stop-color="#f8f3e9"/><stop offset="1" stop-color="#f8f3e9" stop-opacity="0"/></radialGradient></defs><ellipse cx="256" cy="331" rx="126" ry="15" fill="#173e45" opacity=".08"/><circle cx="256" cy="184" r="157" fill="url(#paper)"/><path d="M120 258 257 329 396 258" fill="none" stroke="#cba765" stroke-width="3" opacity=".45"/>'+icon+'</svg>';
  await sharp(Buffer.from(svg)).png().toFile(destination);
 }
 const metadata=await sharp(destination).metadata();if(metadata.format!=="png"||metadata.width!==512)throw Error(category.value);
 manifest.push({code:category.value,name:category.label,image:materialCategoryImage(category.value),width:512,height:384});
}
await writeFile(join(directory,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
console.log("Generated "+manifest.length+" category PNGs (512 × 384).");
