import {readFile,writeFile} from "node:fs/promises";
import {prepareBusiness} from "./market-business-normalize.mjs";
const folder=new URL("../../../seed-data/professionals-materials/",import.meta.url);
const read=async name=>JSON.parse(await readFile(new URL(name,folder),"utf8"));
const [maps,web,sites]=await Promise.all(["maps-source.json","web-discovery.json","website-evidence.json"].map(read));
const byIdentity=new Map(sites.businesses.map(s=>[s.placeId||s.website,s]));
const registrations=[],skipped=[],seen=new Set();
for(const place of [...maps.places,...web.places]){
  const identity=place.placeId||place.website;
  if(seen.has(identity))continue;
  seen.add(identity);
  const result=prepareBusiness(place,byIdentity.get(identity));
  if(result.reason)skipped.push({name:place.title,region:place.discoveryRegion,sourceUrl:place.url,reason:result.reason});
  else registrations.push(result);
}
await writeFile(new URL("registration.json",folder),JSON.stringify({capturedAt:sites.capturedAt,excludedRegions:["New York City"],sourceRuns:maps.runs,registrations},null,2)+"\n");
await writeFile(new URL("exclusions.json",folder),JSON.stringify(skipped,null,2)+"\n");
console.log(JSON.stringify({profiles:registrations.length,professionals:registrations.filter(r=>r.profile.role==="PROFESSIONAL").length,vendors:registrations.filter(r=>r.profile.role==="VENDOR").length,listings:registrations.reduce((s,r)=>s+r.listings.length,0),skipped:skipped.length,regions:[...new Set(registrations.map(r=>r.profile.discoveryRegion))]}));

