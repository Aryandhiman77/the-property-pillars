"use client";
import Button from "@mui/material/Button";
import {FieldHelp} from "@/components/ui/field-help";
import { Copy, Plus, Trash2, Layers } from "lucide-react";
import type { Option } from "@/features/profiles/controls";
import { MaterialSelect } from "@/components/ui/material-fields";
import { requestId } from "@/lib/request-id";
import { WizardField, MoreDetails } from "./wizard-fields";
import {
  areaKeys,
  configurationErrors,
  str,
  type RecordDraft,
} from "./wizard-model";
import styles from "./wizard.module.css";

export function ConfigurationCards({
  rows,
  update,
  known,
  remember,
  showErrors,
  onCurrencyChange,
  currency,
}: {
  rows: RecordDraft[];
  update: (rows: RecordDraft[]) => void;
  known: Option[];
  remember: (o: Option) => void;
  showErrors: boolean;
  currency: string;
  onCurrencyChange:(value:string)=>void;
}) {
  const visible = rows.filter((r) => !r.removed);
  function change(
    row: RecordDraft,
    key: string,
    value: unknown,
    option?: Option,
  ) {
    if(key==="currency"){onCurrencyChange(String(value));return;}
    update(
      rows.map((r) => {
        if (r.clientId !== row.clientId) return r;
        const next:RecordDraft = { ...r, ...(["startingPrice","maximumPrice"].includes(key)&&!r.currency?{currency}:{}), [key]: value };
        if (key === "categoryId" && value !== r.categoryId) {
          next.typeId = null;
          next.type = undefined;
          next.bedrooms = null;
          next.bathrooms = null;
          next.balconies = null;
          next.fitOut = null;
        }
        if ((key === "categoryId" || key === "typeId") && value !== r[key]) {
          for (const area of areaKeys) next[area] = null;
          next._areaBasis = null;
        }
        if (key === "categoryId" && option) next.category = option;
        if (key === "typeId" && option) next.type = option;
        if (key === "priceMode" && value === "ON_REQUEST") {
          next.startingPrice = null;
          next.maximumPrice = null;
          next.currency = null;
        }
        if (key === "priceMode" && value !== "ON_REQUEST" && !next.currency)
          next.currency = currency;
        return next;
      }),
    );
  }
  return (
    <div data-field="configurations" className={styles.stack}>
      <div className={styles.sectionHeading}>
        <h2>
          <Layers size={19} /> Property configurations
        </h2>
        <Button
          type="button"
          startIcon={<Plus size={16} />}
          onClick={() =>
            update([
              ...rows,
              {
                clientId: requestId(),
                name: "",
                active: true,
                priceMode: "EXACT",
                currency,
                sortOrder: visible.length,
              },
            ])
          }
        >
          Add configuration
        </Button>
      </div>
      <p className={styles.hint}>
        Add a layout such as “2 BHK Apartment” or “150 sq yd Plot”. Individual
        unit inventory can be added later.
      </p>
      {!visible.length && (
        <p className={styles.empty}>Add your first configuration.</p>
      )}
      {visible.map((row, index) => {
        const category =
          known.find((o) => o.id === row.categoryId) ??
          (row.category as Option | undefined);
        const type =
          known.find((o) => o.id === row.typeId) ??
          (row.type as Option | undefined);
        const plotted = /plot|land/i.test(
          str(type?.name) + " " + str(type?.code) + " " + str(category?.code),
        );
        const residential = category?.code === "RESIDENTIAL" && !plotted;
        const errors = showErrors ? configurationErrors(row) : {};
        const changeField = (key: string, value: unknown, option?: Option) =>
          change(row, key, value, option);
        const props = {
          values: {...row,currency:row.currency||currency},
          change: changeField,
          errors,
          known,
          remember,
        };
        const selectedArea =
          str(row._areaBasis) ||
          (plotted
            ? "plotArea"
            : areaKeys
                .filter((k) => k !== "plotArea")
                .find((k) => row[k] != null) || "carpetArea");
        const referenced =
          Number(
            (row._count as { units?: number; plans?: number } | undefined)
              ?.units || 0,
          ) +
            Number((row._count as { plans?: number } | undefined)?.plans || 0) >
          0;
        return (
          <article
            key={row.clientId}
            className={styles.card}
            data-config={index}
            data-inactive={row.active === false || undefined}
          >
            <div className={styles.sectionHeading}>
              <h3>
                Configuration {index + 1}
                {row.active === false ? " · Inactive" : ""}
              </h3>
              <div className={styles.inline}>
                <Button
                  type="button"
                  aria-label={`Duplicate configuration ${index + 1}`}
                  onClick={() =>
                    update([
                      ...rows,
                      {
                        ...row,
                        id: undefined,
                        clientId: requestId(),
                        name: str(row.name) + " copy",
                        _count: undefined,
                        sortOrder: visible.length,
                        active: true,
                      },
                    ])
                  }
                >
                  <Copy size={16} /> Duplicate
                </Button>
                <Button
                  type="button"
                  aria-label={`Remove configuration ${index + 1}`}
                  onClick={() => {
                    if (row.id && referenced)
                      change(row, "active", row.active === false);
                    else
                      update(
                        rows.map((r) =>
                          r.clientId === row.clientId
                            ? { ...r, removed: true }
                            : r,
                        ),
                      );
                  }}
                >
                  {referenced ? (
                    row.active === false ? (
                      "Reactivate"
                    ) : (
                      "Deactivate"
                    )
                  ) : (
                    <>
                      <Trash2 size={16} /> Remove
                    </>
                  )}
                </Button>
              </div>
            </div>
            {referenced && (
              <p className={styles.hint}>
                Linked inventory and plans are retained. Active units must be
                deactivated before their configuration
                can be deactivated.
              </p>
            )}
            <div className={styles.grid}>
              <WizardField
                {...props}
                name="name"
                label="Configuration name"
                help="Name this layout or unit type, for example 2 BHK – Type A. This is different from the overall project name."
                required
                placeholder="e.g. 2 BHK – Type A"
              />
              <WizardField
                {...props}
                name="categoryId"
                label="Property category"
                required
                master="PROPERTY_CATEGORY"
              />
              <WizardField
                {...props}
                name="typeId"
                label="Property type"
                required
                master="PROPERTY_TYPE"
                parent={str(row.categoryId)}
                disabled={!row.categoryId}
              />
              <WizardField
                {...props}
                name="areaUnitId"
                label="Area unit"
                required
                master="AREA_UNIT"
              />
              {!plotted && (
                <label className={styles.field}>
                  <span>Area measurement <FieldHelp label="Area measurement">Choose which area the entered measurement describes. Carpet area is usable interior space; built-up includes walls; super built-up also includes the applicable share of common areas. Use the same selected area unit.</FieldHelp></span>
                  <MaterialSelect
                    aria-label={`Area measurement for configuration ${index + 1}`}
                    value={selectedArea}
                    onChange={(e) => change(row, "_areaBasis", e.target.value)}
                  >
                    {areaKeys
                      .filter((k) => k !== "plotArea")
                      .map((k) => (
                        <option key={k} value={k}>
                          {areaLabel(k)}
                        </option>
                      ))}
                  </MaterialSelect>
                </label>
              )}
              <div data-field="area">
                <WizardField
                  {...props}
                  name={plotted ? "plotArea" : selectedArea}
                  label={plotted ? "Plot area" : areaLabel(selectedArea)}
                  type="number"
                  required
                  placeholder="e.g. 1250"
                />
                {errors.area && (
                  <small className={styles.error} role="alert">
                    {errors.area}
                  </small>
                )}
              </div>
              {residential && (
                <>
                  <WizardField
                    {...props}
                    name="bedrooms"
                    label="Bedrooms"
                    type="number"
                    placeholder="e.g. 2"
                  />
                  <WizardField
                    {...props}
                    name="bathrooms"
                    label="Bathrooms"
                    type="number"
                    placeholder="e.g. 2"
                  />
                  <WizardField
                    {...props}
                    name="balconies"
                    label="Balconies"
                    type="number"
                    placeholder="e.g. 1"
                  />
                </>
              )}
              {!residential && !plotted && (
                <WizardField
                  {...props}
                  name="fitOut"
                  label="Fit-out"
                  placeholder="e.g. Bare shell or fully fitted"
                  options={[...new Set(["Bare shell","Warm shell","Fitted","Fully fitted",...(row.fitOut?[str(row.fitOut)]:[])])]}
                />
              )}
              <WizardField
                {...props}
                name="priceMode"
                label="Price display"
                required
                options={["EXACT", "RANGE", "ON_REQUEST"]}
              />
              {row.priceMode !== "ON_REQUEST" && (
                <>
                  {errors.currency&&<small className={styles.error} role="alert">{errors.currency}</small>}
                  <WizardField
                    {...props}
                    name="startingPrice"
                    help="Enter the amount for this configuration in the selected currency and unit. For a range, enter its lower end here."
                    label={
                      row.priceMode === "RANGE" ? "Minimum price" : "Price"
                    }
                    required
                    type="number"
                    placeholder="e.g. 7500000"
                  />
                  {row.priceMode === "RANGE" && (
                    <WizardField
                      {...props}
                      name="maximumPrice"
                      help="Enter the upper price for this configuration in the selected currency and unit. It must not be below the minimum."
                      label="Maximum price"
                      required
                      type="number"
                      placeholder="e.g. 8500000"
                    />
                  )}
                </>
              )}
            </div>
            <MoreDetails title="Additional configuration details">
              {!plotted &&
                areaKeys
                  .filter((k) => k !== "plotArea" && k !== selectedArea)
                  .map((k) => (
                    <WizardField
                      key={k}
                      {...props}
                      name={k}
                      label={areaLabel(k)}
                      type="number"
                      placeholder="Enter measured area"
                    />
                  ))}
              <WizardField
                {...props}
                name="description"
                label="Configuration description"
                type="textarea"
                placeholder="Explain the layout and its features"
              />
            </MoreDetails>
          </article>
        );
      })}
    </div>
  );
}
function areaLabel(key: string) {
  return (
    {
      carpetArea: "Carpet area",
      builtUpArea: "Built-up area",
      superBuiltUpArea: "Super built-up area",
      plotArea: "Plot area",
    }[key] || "Area"
  );
}
