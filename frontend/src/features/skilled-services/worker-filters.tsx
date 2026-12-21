"use client";
import { useEffect, useState } from "react";
import { FilterContainer } from "@/features/marketplace/filter-container";
import type { ResultFilters } from "@/features/marketplace/result-filters";
import { apiRequest } from "@/lib/api/client";
import { LocationCurrency } from "@/components/ui/location-currency";
import { RememberedServiceLocation } from "./remembered-location";
import css from "./worker-filters.module.css";
export function WorkerFilters({
  value,
  onChange,
  facetQuery,
  locationFilter,
  clearAll,
}: ResultFilters) {
  const fields = new URLSearchParams(value),
    [facets, setFacets] = useState<Record<string, string[]>>({});
  const [categorySearch,setCategorySearch]=useState("");
  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<Record<string, string[]>>(
      "/public/workers/facets?" + (facetQuery ?? ""),
      { signal: controller.signal },
    )
      .then(setFacets)
      .catch(() => {});
    return () => controller.abort();
  }, [facetQuery]);
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(fields);
    if (value) next.set(key, value);
    else next.delete(key);
    onChange(next.toString());
  };
  return (
    <FilterContainer reset={clearAll} count={[...fields].length}>
      <div className={css.filters}>
        {locationFilter?.(facets)}
        <RememberedServiceLocation />
        <div className={css.chips}>
          {[
            ["AVAILABLE", "Available"],
            ["BUSY", "Busy"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={fields.get("availability") === key}
              onClick={() =>
                set(
                  "availability",
                  fields.get("availability") === key ? "" : key,
                )
              }
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          <input
            type="checkbox"
            checked={fields.get("travel") === "1"}
            onChange={(event) => set("travel", event.target.checked ? "1" : "")}
          />
          Willing to travel
        </label>
        <fieldset aria-label="Work categories"><legend>Categories</legend>
          <input type="search" aria-label="Search work categories" placeholder="Search categories" value={categorySearch} onChange={event=>setCategorySearch(event.target.value)}/>
          <div className={css.chips}><button type="button" aria-pressed={!fields.get("trade")} onClick={()=>set("trade","")}>All categories</button>
            {[...new Set([...(facets.trade??[]),...(fields.get("trade")?[fields.get("trade")!]:[])])].filter(trade=>trade.toLowerCase().includes(categorySearch.toLowerCase())).map(trade=><button key={trade} type="button" aria-pressed={fields.get("trade")===trade} onClick={()=>set("trade",fields.get("trade")===trade?"":trade)}>{trade}</button>)}
          </div>
        </fieldset>
        <label>
          Distance from selected location
          <select
            value={fields.get("radius") ?? ""}
            onChange={(event) => set("radius", event.target.value)}
          >
            <option value="">All service areas</option>
            {[5, 10, 25, 50].map((radius) => (
              <option key={radius} value={radius}>
                Within {radius} km
              </option>
            ))}
          </select>
          <small>Approximate distances use public service-area centres.</small>
        </label>
        <label>
          Minimum experience
          <select
            value={fields.get("experience") ?? ""}
            onChange={(event) => set("experience", event.target.value)}
          >
            <option value="">Any experience</option>
            {[1, 3, 5, 10, 15].map((years) => (
              <option key={years} value={years}>
                {years}+ years
              </option>
            ))}
          </select>
        </label>
        <label>
          Minimum rating
          <select
            value={fields.get("rating") ?? ""}
            onChange={(event) => set("rating", event.target.value)}
          >
            <option value="">Any rating</option>
            {[3, 4, 4.5].map((rating) => (
              <option key={rating} value={rating}>
                {rating}+ stars
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Service rate</legend>
          <LocationCurrency
            value={fields.get("currency") ?? ""}
            onChange={(currency) => {
              if (fields.has("minPrice") || fields.has("maxPrice"))
                set("currency", currency);
            }}
          />
          <div className={css.prices}>
            {["minPrice", "maxPrice"].map((key, index) => (
              <label key={key}>
                {index ? "Maximum" : "Minimum"}
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Any"
                  value={fields.get(key) ?? ""}
                  onChange={(event) => set(key, event.target.value)}
                />
              </label>
            ))}
          </div>
          <small>
            Rates retain each worker’s hourly, daily or service basis.
          </small>
        </fieldset>
      </div>
    </FilterContainer>
  );
}
