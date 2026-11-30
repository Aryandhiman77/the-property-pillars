import {searchDeliveryCities,catalogRegions} from "../src/locations/delivery-cities.ts";
import {readFile} from "node:fs/promises";
import {gunzipSync} from "node:zlib";
const cities=["Noida","Mumbai","Ambala","Chandigarh","Pune","Bengaluru","Delhi","Patna"];
for(const name of cities){
  if(!searchDeliveryCities("IN",name).length)throw Error("City catalogue has no match for "+name);
}
if(!catalogRegions("IN").includes("Bihar"))throw Error("Missing Bihar region");
const nearby=JSON.parse(gunzipSync(await readFile(new URL("../data/nearby-places.json.gz",import.meta.url))).toString("utf8"));
if(!Array.isArray(nearby)||!nearby.length)throw Error("Nearby catalogue is empty");
console.log(JSON.stringify({citySearches:cities.length,nearbyPlaces:nearby.length,regions:catalogRegions("IN").length}));

