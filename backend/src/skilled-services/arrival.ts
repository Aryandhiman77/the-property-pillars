import type {Prisma,SkilledWorkerService} from "@prisma/client";
import {env} from "../config/env.js";
import {metres,type Fix} from "./security.js";

export type ArrivalEvidence={source:"GPS"|"TEST";detectedAt:string;radiusMeters:number;distanceMeters:number;accuracyMeters:number};
export function serviceArrival(value:Prisma.JsonValue|null):ArrivalEvidence|undefined {
  if(!value||typeof value!=="object"||Array.isArray(value))return;
  const arrival=value.arrival;
  if(!arrival||typeof arrival!=="object"||Array.isArray(arrival)||(arrival.source!=="GPS"&&!(arrival.source==="TEST"&&env.locationTestingEnabled)))return;
  const {detectedAt,radiusMeters,distanceMeters,accuracyMeters}=arrival;
  if(typeof detectedAt!=="string"||!Number.isFinite(Date.parse(detectedAt))||typeof radiusMeters!=="number"||!Number.isFinite(radiusMeters)||radiusMeters<=0||typeof distanceMeters!=="number"||!Number.isFinite(distanceMeters)||distanceMeters<0||distanceMeters>radiusMeters||typeof accuracyMeters!=="number"||!Number.isFinite(accuracyMeters)||accuracyMeters<=0||accuracyMeters>radiusMeters)return;
  return {source:arrival.source as "GPS"|"TEST",detectedAt,radiusMeters,distanceMeters,accuracyMeters};
}
export function arrivalEvidence(fix:Fix,destination:{latitude:number|null;longitude:number|null},radiusMeters=env.SKILLED_WORKER_ARRIVAL_RADIUS_METERS,source:"GPS"|"TEST"="GPS"):ArrivalEvidence|undefined {
  if(source==="TEST"&&!env.locationTestingEnabled)return;
  // Coarse GPS still renders normally. Its uncertainty must not release a code
  // for a distant worker, and a selected static address is not an arrival fix.
  if(destination.latitude===null||destination.longitude===null||![fix.latitude,fix.longitude,fix.accuracy,fix.deviceAt,destination.latitude,destination.longitude,radiusMeters].every(Number.isFinite)||Math.abs(fix.latitude)>90||Math.abs(fix.longitude)>180||fix.accuracy<=0||fix.accuracy>radiusMeters||Date.now()-fix.deviceAt>30000||fix.deviceAt>Date.now()+1000)return;
  const distanceMeters=metres(fix,{latitude:destination.latitude,longitude:destination.longitude});
  if(distanceMeters>radiusMeters)return;
  return {source,detectedAt:new Date().toISOString(),radiusMeters,distanceMeters,accuracyMeters:fix.accuracy};
}
export function completionCodeReady(service:Pick<SkilledWorkerService,"mode"|"status"|"arrivedAt"|"acceptanceLocation">) {
  // Existing requests already marked arrived retain access to their code.
  return service.mode==="NORMAL"||Boolean(serviceArrival(service.acceptanceLocation))||service.status==="ARRIVED"&&Boolean(service.arrivedAt);
}
