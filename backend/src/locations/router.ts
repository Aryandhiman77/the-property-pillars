import { Router, type Router as ExpressRouter } from "express";
import { z } from "zod";

import { sendSuccess } from "../helpers/api-response.js";
import { ApiError } from "../utils/api-error.js";
import { asyncHandler } from "../utils/async-handler.js";
import { listingCountry } from "../workspace/listing-geography.js";
import { catalogRegions, getDeliveryCity, getDeliveryCityCentre, findDeliveryCities, searchDeliveryCities,nearestDeliveryCity } from "./delivery-cities.js";
import { parseInput } from "../helpers/parse-input.js";
import { env } from "../config/env.js";
import { workspacePrisma } from "../workspace/db.js";
import { postalPincodeService, type PincodeLookupService } from "./service.js";
import {reverseAddress} from "./reverse-address.js";
import {requireSession} from "../middleware/session.middleware.js";
import {resolveMapLink} from "../workspace/map-location.js";
import {isGoogleMapsLink} from "@the-property-pillar/contracts";
import {locationRateLimiter} from "../middleware/rate-limit.middleware.js";

function pathParam(value: string | string[] | undefined): string {
  const normalized = Array.isArray(value) ? value[0] : value;
  if (!normalized) {
    throw new ApiError(400, "INVALID_PINCODE", "PIN code is required.");
  }
  return normalized;
}

export function createLocationsRouter(
  service: PincodeLookupService = postalPincodeService,
): ExpressRouter {
  const router = Router();
  router.post("/reverse-address",locationRateLimiter,asyncHandler(async(req,res)=>{
    const point=parseInput(z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).strict(),req.body);
    res.set("Cache-Control","private, no-store");sendSuccess(res,await reverseAddress(point.latitude,point.longitude));
  }));
  router.post("/resolve-pin",requireSession,asyncHandler(async(req,res)=>{
    const {link}=parseInput(z.object({link:z.string().max(2048).refine(isGoogleMapsLink,"Paste a Google Maps place or share link.")}).strict(),req.body);
    const point=await resolveMapLink(link);if(!point)throw new ApiError(422,"MAP_PIN_UNAVAILABLE","This link does not contain a location pin. Choose a pin on the map instead.");
    res.set("Cache-Control","private, no-store");sendSuccess(res,point);
  }));
  router.get("/map-centre",asyncHandler(async(req,res)=>{
    const value=parseInput(z.object({city:z.string().trim().min(2).max(120),country:z.string().regex(/^[A-Z]{2}$/)}).strict(),req.query),matches=findDeliveryCities(value.city,value.country);
    const match=matches.find(city=>city.name.toLowerCase()===value.city.toLowerCase())??(matches.length===1?matches[0]:undefined),centre=match&&getDeliveryCityCentre(match.id);
    if(!centre)throw new ApiError(422,"CITY_PIN_UNAVAILABLE","Enter a nearby city or paste a Google Maps pin link to position the map.");
    sendSuccess(res,centre);
  }));
  router.get("/nearest",asyncHandler(async(req,res)=>{const point=parseInput(z.object({latitude:z.coerce.number().min(-90).max(90),longitude:z.coerce.number().min(-180).max(180)}),req.query);res.set("Cache-Control","private, no-store");sendSuccess(res,nearestDeliveryCity(point.latitude,point.longitude,150)??null);}));
  const deliveryQuery = z.object({country: listingCountry, q: z.string().trim().max(120).default("")});
  router.get("/places", asyncHandler(async (request, response) => {
    const query = parseInput(deliveryQuery.extend({kind: z.enum(["state", "city", "locality"]),
      state: z.string().trim().max(120).optional(), cityId: z.string().regex(/^\d{1,12}$/).optional()}), request.query);
    if (query.kind === "state") {
      sendSuccess(response, catalogRegions(query.country).filter((name) => name.toLowerCase().includes(query.q.toLowerCase())).map((name) => ({id: name, name})));
      return;
    }
    if (query.kind === "city") {
      sendSuccess(response, searchDeliveryCities(query.country, query.q, query.state));
      return;
    }
    const city = getDeliveryCity(query.cityId);
    if (!city || city.countryCode !== query.country) {sendSuccess(response, []); return;}
    const tenantId = request.session?.tenantId ?? env.PUBLIC_TENANT_ID;
    const areas = await workspacePrisma.$queryRaw<Array<{name: string}>>`
      SELECT DISTINCT data->>'locality' AS name FROM "WorkspaceItem"
      WHERE "tenantId" = ${tenantId} AND collection IN ('PROPERTIES', 'JOBS') AND status = 'PUBLISHED' AND "publicAt" IS NOT NULL
        AND length(data->>'locality') > 0 AND strpos(lower(data->>'locality'), lower(${query.q})) > 0
        AND (data->>'placeCityId' = ${city.id} OR (lower(data->>'city') = lower(${city.name})
          AND coalesce(data->>'countryCode', 'IN') = ${city.countryCode}
          AND (data->>'state' IS NULL OR lower(data->>'state') = lower(${city.region}))))
      ORDER BY name LIMIT 30
    `;
    sendSuccess(response, areas.map(({name}) => ({id: name, name})));
  }));
  router.get("/delivery-cities", asyncHandler(async (request, response) => {
    const query = deliveryQuery.safeParse(request.query);
    if (!query.success) throw new ApiError(400, "INVALID_DELIVERY_CITY_SEARCH", "Choose a country and enter up to 120 characters.");
    response.setHeader("Cache-Control", "public, max-age=86400");
    sendSuccess(response, searchDeliveryCities(query.data.country, query.data.q));
  }));
  router.get(
    "/pincode/:pincode",
    asyncHandler(async (request, response) => {
      const location = await service.lookup(pathParam(request.params.pincode));
      response.setHeader(
        "Cache-Control",
        "public, max-age=86400, stale-if-error=604800",
      );
      sendSuccess(response, location);
    }),
  );
  return router;
}

export const locationsRouter: ExpressRouter = createLocationsRouter();
