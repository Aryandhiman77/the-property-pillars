"use client";
import { useState, type InputHTMLAttributes } from "react";
import {
  currencySymbol,
  expandPriceAmount,
  formatCompactPrice,
  priceParts,
  priceUnits,
  type PriceUnit,
} from "@the-property-pillar/contracts";
import { CurrencySelect } from "./currency-select";
import css from "./price-amount-input.module.css";
type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "size"
> & {
  value: unknown;
  currency?: string;
  onChange: (value: string) => void;
  onCurrencyChange?: (currency: string) => void;
  label: string;
  hint?: boolean;
};
export function PriceAmountInput({
  value,
  currency = "INR",
  onChange,
  onCurrencyChange,
  label,
  hint = false,
  ...attrs
}: Props) {
  const base = value == null ? "" : String(value),
    parts = priceParts(base, currency);
  const [draft, setDraft] = useState<{
    base: string;
    amount: string;
    unit: PriceUnit;
    currency: string;
  }>();
  const current =
    draft?.base === base && draft.currency === currency
      ? draft
      : {
          base,
          amount: base ? String(parts.amount) : "",
          unit: base
            ? parts.unit
            : currency === "INR"
              ? ("LAKH" as const)
              : ("UNIT" as const),
          currency,
        };
  function update(amount: string, unit: PriceUnit) {
    const next = expandPriceAmount(amount, unit);
    setDraft({ base: next, amount, unit, currency });
    onChange(next);
  }
  return (
    <span className={css.field} data-price-amount>
      <span
        className={css.control}
        data-invalid={attrs["aria-invalid"] || undefined}
      >
        {onCurrencyChange ? (
          <CurrencySelect
            className={css.currencySelect}
            aria-label={label + " currency"}
            value={currency}
            disabled={attrs.disabled || attrs.readOnly}
            onChange={(e) => onCurrencyChange(e.target.value)}
          />
        ) : (
          <span className={css.symbol} aria-hidden="true">
            {currencySymbol(currency)}
          </span>
        )}
        <input
          {...attrs}
          type="text"
          inputMode="decimal"
          aria-label={attrs["aria-label"] || label}
          pattern="(?:\d+(?:\.\d*)?|\.\d+)"
          maxLength={22}
          value={current.amount}
          onChange={(event) => {
            if (/^(?:\d*(?:\.\d*)?)$/.test(event.target.value))
              update(event.target.value, current.unit);
          }}
        />
        <select
          aria-label={label + " unit"}
          value={current.unit}
          disabled={attrs.disabled || attrs.readOnly}
          onChange={(event) =>
            update(current.amount, event.target.value as PriceUnit)
          }
        >
          {priceUnits.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {attrs.name && (
          <input
            type="hidden"
            name={attrs.name + "Unit"}
            value={current.unit}
          />
        )}
      </span>
      {hint && base && (
        <small className={css.hint}>{formatCompactPrice(base, currency)}</small>
      )}
    </span>
  );
}
