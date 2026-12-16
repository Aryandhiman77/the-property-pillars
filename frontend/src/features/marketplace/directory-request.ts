import type {DirectoryKey} from "@/config/marketplace";
import {discoveryLocationParams} from "../location/discovery-location";

type Place = {city: string; county?:string; area: string; state: string; countryCode?: string;latitude?:number;longitude?:number};
export function directorySupportsCountry(kind: DirectoryKey) {
  return ["properties", "jobs", "dealers", "materials","workers","professionals"].includes(kind);
}

export function directoryLocationParams(kind: DirectoryKey, place: Place | null, city = "", country = "",useDefaultScope=true) {
  const params = new URLSearchParams();
  const nearby = useDefaultScope && !city && !country ? place : null;
  if (nearby&&useDefaultScope) for (const [key,value] of discoveryLocationParams(nearby)) params.append(key,value);
  if (city) params.set("location", city.slice(0, 120));
  if (nearby?.area) params.set("nearArea", nearby.area);
  if (nearby?.state) params.set("nearState", nearby.state);
  const workerOrigin=nearby;
  if(["workers","professionals"].includes(kind)&&workerOrigin?.latitude!=null&&workerOrigin.longitude!=null){params.set("latitude",String(workerOrigin.latitude));params.set("longitude",String(workerOrigin.longitude));}
  if (directorySupportsCountry(kind)) {
    if (nearby?.countryCode) params.set("nearCountry", nearby.countryCode);
    if (country) params.set("country", country);
  }
  return params;
}
