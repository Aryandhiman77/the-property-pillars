export type SavedAddress = {
  id: string;
  name: string;
  mobile: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  county?: string;
  pinConfirmed?: boolean;
  state: string;
  countryCode: string;
  postalCode: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  source: "GPS" | "MANUAL";
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};
export type AddressInput = Omit<
  SavedAddress,
  "id" | "createdAt" | "updatedAt"
> & { pinConfirmed: true };
/** GPS can create a partial address; service enquiries require these details. */
export function missingServiceAddressFields(
  address: Pick<
    SavedAddress,
    | "name"
    | "mobile"
    | "addressLine1"
    | "landmark"
    | "city"
    | "countryCode"
    | "postalCode"
  > & {pinConfirmed?: boolean},
) {
  const fields = [
    ["name", "Name", 2],
    ["mobile", "Mobile number", 7],
    ["addressLine1", "Address line 1", 3],
    ["landmark", "Landmark", 1],
    ["city", "City", 2],
    ["countryCode", "Country", 2],
    ["postalCode", "Postal code", 1],
  ] as const;
  const missing: Array<{key:typeof fields[number][0]|"pinConfirmed";label:string}> = fields
    .filter(([key, , min]) => !address[key] || address[key].trim().length < min)
    .map(([key, label]) => ({ key, label }));
  if (address.pinConfirmed === false) missing.push({key: "pinConfirmed", label: "Confirm the map pin"});
  return missing;
}
export function addressText(
  address: Pick<
    SavedAddress,
    | "addressLine1"
    | "addressLine2"
    | "landmark"
    | "city"
    | "county"
    | "state"
    | "postalCode"
    | "countryCode"
  >,
) {
  const country =
    new Intl.DisplayNames(["en"], { type: "region" }).of(address.countryCode) ||
    address.countryCode;
  return [
    ...new Set(
      [
        address.addressLine1,
        address.addressLine2,
        address.landmark,
        address.city,
        address.county || "",
        address.state,
        address.postalCode,
        country,
      ]
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].join(", ");
}
