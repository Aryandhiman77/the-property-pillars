"use client";

import { useEffect } from "react";
import { CurrencySelect } from "./currency-select";
import { useSiteLocation } from "@/features/location/site-location";
import { currencyForCountry } from "@/config/listing-geography";
import { currencySymbol } from "@the-property-pillar/contracts";
import styles from "./location-currency.module.css";

export function useLocationCurrency(countryCode?: string) {
  const { place } = useSiteLocation();
  const country = (countryCode || place?.countryCode || "IN").toUpperCase();
  return { country, currency: currencyForCountry(country) || "INR" };
}

export function LocationCurrency({
  countryCode,
  name,
  value,
  onChange,
  label = "Currency",
  id,
  editable = false,
}: {
  countryCode?: string;
  name?: string;
  value?: string;
  onChange?: (currency: string) => void;
  label?: string;
  id?: string;
  editable?: boolean;
}) {
  const { currency: locationCurrency } = useLocationCurrency(countryCode);
  const currency = value && /^[A-Z]{3}$/.test(value) ? value : locationCurrency;
  useEffect(() => {
    if (onChange && value !== currency) onChange(currency);
  }, [currency, value, onChange]);
  return (
    <span id={id} className={styles.currency} role="group" aria-label={label}>
      {editable ? (
        <CurrencySelect
          aria-label={label}
          name={name}
          value={currency}
          onChange={(event) => onChange?.(event.target.value)}
        />
      ) : (
        <span title={currency}>{currencySymbol(currency)}</span>
      )}
      {!editable && name && (
        <input type="hidden" name={name} value={currency} />
      )}
    </span>
  );
}
