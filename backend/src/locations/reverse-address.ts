import { z } from "zod";
import { postalPincodeService, type PincodeLookupService } from "./service.js";

export type AddressSuggestion = {
  addressLine1?: string;
  addressLine2?: string;
  landmark?: string;
  name?: string;
  street?: string;
  village?: string;
  city?: string;
  county?: string;
  country?: string;
  state?: string;
  stateCode?: string | null;
  countryCode?: string;
  postalCode?: string;
  attribution?: string;
};
const feature = z.object({
  properties: z
    .object({
      name: z.string().optional(),
      street: z.string().optional(),
      housenumber: z.string().optional(),
      district: z.string().optional(),
      suburb: z.string().optional(),
      village: z.string().optional(),
      city: z.string().optional(),
      county: z.string().optional(),
      country: z.string().optional(),
      state: z.string().optional(),
      countrycode: z.string().optional(),
      postcode: z.string().optional(),
      type: z.string().optional(),
      osm_key: z.string().optional(),
    })
    .passthrough(),
});
export function photonAddress(payload: unknown): AddressSuggestion | undefined {
  const parsed = z
    .object({ features: z.array(feature).max(10) })
    .safeParse(payload);
  const p = parsed.success ? parsed.data.features[0]?.properties : undefined;
  if (!p) return;
  return {
    addressLine1: [...new Set([p.name,[p.housenumber,p.street].filter(Boolean).join(", "),p.village].map(s=>s?.trim()).filter(Boolean))].join(", ") || undefined,
    addressLine2: p.suburb || p.district,
    landmark: p.name,
    name:p.name,street:p.street,village:p.village,
    // Keep administrative county separate from the postal city.
    city: p.city || p.village || p.county,
    county: p.county,
    country: p.country,
    state: p.state,
    countryCode: /^[a-z]{2}$/i.test(p.countrycode ?? "")
      ? p.countrycode!.toUpperCase()
      : undefined,
    postalCode: p.postcode,
    attribution: "OpenStreetMap contributors",
  };
}

export async function resolvePostalAddress(value: AddressSuggestion, postal: PincodeLookupService): Promise<AddressSuggestion> {
  if (value.countryCode !== "IN" || !/^[1-9]\d{5}$/.test(value.postalCode ?? "")) return value;
  try {
    const found = await postal.lookup(value.postalCode!);
    return {...value, city: found.city?.trim() || value.city, state: found.state?.trim() || value.state,
      stateCode: found.stateCode || value.stateCode};
  } catch { return value; }
}

export function createReverseAddressLookup(fetcher: typeof fetch = fetch, postal?: PincodeLookupService) {
  const cache = new Map<string, { at: number; value: AddressSuggestion }>(),
    pending = new Map<string, Promise<AddressSuggestion>>();
  let nextAllowed = 0;
  return async (
    latitude: number,
    longitude: number,
  ): Promise<AddressSuggestion> => {
    const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`,
      stored = cache.get(key);
    if (stored && Date.now() - stored.at < 86400000) return stored.value;
    if (pending.has(key)) return pending.get(key)!;
    const task = (async () => {
      let value: AddressSuggestion | undefined;
      // User-approved, occasional address confirmation. Never send names, phone numbers or tracking updates.
      {
        const wait = Math.max(0,nextAllowed-Date.now());
        nextAllowed = Date.now() + wait + 1100;
        if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
        try {
          const endpoint = new URL(
            process.env.ADDRESS_REVERSE_URL ||
              "https://photon.komoot.io/reverse",
          );
          endpoint.search = new URLSearchParams({
            lat: String(latitude),
            lon: String(longitude),
            limit: "1",
            lang: "en",
            radius: "0.5",
          }).toString();
          const response = await fetcher(endpoint, {
            signal: AbortSignal.timeout(4000),
            headers: {
              Accept: "application/json",
              "User-Agent": "ThePropertyPillar/1.0 (address confirmation)",
            },
          });
          if (response.ok) value = photonAddress(await response.json());
        } catch {
          /* Manual address entry and the local catalogue remain available. */
        }
      }
      // A nearest settlement's centre is not an address or an administrative
      // boundary. Leave missing labels editable instead of inventing a city.
      value ??= {};
      if (postal) value = await resolvePostalAddress(value, postal);
      if (cache.size >= 500) cache.delete(cache.keys().next().value!);
      if (Object.values(value).some(Boolean))
        cache.set(key, { at: Date.now(), value });
      return value;
    })();
    pending.set(key, task);
    try {
      return await task;
    } finally {
      pending.delete(key);
    }
  };
}
export const reverseAddress = createReverseAddressLookup(fetch, postalPincodeService);
