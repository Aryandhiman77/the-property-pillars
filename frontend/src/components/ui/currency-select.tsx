"use client";
import { listingCurrencyCodes } from "@the-property-pillar/contracts";
import type { SelectHTMLAttributes } from "react";

function symbol(code: string) {
  if (!/^[A-Z]{3}$/.test(code)) return "¤";
  const part = new Intl.NumberFormat("en", {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find((part) => part.type === "currency")?.value;
  return part && part !== code ? part : "¤";
}
const options = listingCurrencyCodes.map((code) => ({
  code,
  symbol: symbol(code),
}));
export function CurrencySelect({
  value,
  ...attrs
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "value"> & { value: string }) {
  return (
    <select {...attrs} value={value} title={value}>
      {!options.some((option) => option.code === value) && (
        <option value={value} aria-label={value} title={value}>
          {symbol(value)}
        </option>
      )}
      {options.map((option) => (
        <option
          key={option.code}
          value={option.code}
          aria-label={option.code}
          title={option.code}
        >
          {option.symbol}
        </option>
      ))}
    </select>
  );
}
