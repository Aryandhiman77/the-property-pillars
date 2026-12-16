export type LocationAddressDraft = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  addressLine1: string;
  addressLine2: string;
  landmark?: string;
  city: string;
  county?: string;
  country?: string;
  stateCode?: string | null;
  state: string;
  countryCode: string;
  postalCode: string;
};
export const guestLocationAddressKey = "tpp-guest-location-address-v2";
const guestLocationInitializedKey="tpp-guest-location-address-initialized-v1";
export function guestLocationAddressInitialized(){
  try{return localStorage.getItem(guestLocationInitializedKey)==="1"||Boolean(readGuestLocationAddress());}catch{return false;}
}
export function readGuestLocationAddress(): LocationAddressDraft | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(guestLocationAddressKey) ?? "null",
    );
    if (
      !value ||
      !Number.isFinite(value.accuracy) ||
      value.accuracy <= 0 ||
      value.accuracy > 1000 ||
      !Number.isFinite(value.latitude) ||
      Math.abs(value.latitude) > 90 ||
      !Number.isFinite(value.longitude) ||
      Math.abs(value.longitude) > 180
    )
      return null;
    if (
      ![
        "addressLine1",
        "addressLine2",
        "city",
        "state",
        "countryCode",
        "postalCode",
      ].every((key) => typeof value[key] === "string")
    )
      return null;
    return {
      ...value,
      landmark: typeof value.landmark==="string"?value.landmark.slice(0,200):"",
      accuracy:
        Number.isFinite(value.accuracy) &&
        value.accuracy > 0 &&
        value.accuracy <= 1000
          ? value.accuracy
          : null,
    };
  } catch {
    return null;
  }
}
export function writeGuestLocationAddress(value: LocationAddressDraft | null,editFirst=false) {
  try {
    localStorage.removeItem("tpp-guest-location-address-v1");
    if (value){
      if(guestLocationAddressInitialized()&&!editFirst)return;
      localStorage.setItem(guestLocationAddressKey, JSON.stringify(value));
      localStorage.setItem(guestLocationInitializedKey,"1");
    }else {
      if(readGuestLocationAddress())localStorage.setItem(guestLocationInitializedKey,"1");
      localStorage.removeItem(guestLocationAddressKey);
    }
  } catch {}
}
