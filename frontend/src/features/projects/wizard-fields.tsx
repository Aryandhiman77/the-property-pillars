"use client";
import { useId, type ReactNode } from "react";
import {projectDevelopmentLabel,type MasterKind} from "@the-property-pillar/contracts";
import {
  MaterialInput,
  MaterialSelect,
  MaterialTextarea,
} from "@/components/ui/material-fields";
import { MasterSelect, type Option } from "@/features/profiles/controls";
import { FieldHelp } from "@/components/ui/field-help";
import {projectFieldHelp} from "@/features/marketplace/form-field-guidance";
import {
  LocationCurrency,
  useLocationCurrency,
} from "@/components/ui/location-currency";
import { str, type Data, type Errors } from "./wizard-model";
import {PriceAmountInput} from "@/components/ui/price-amount-input";
import styles from "./wizard.module.css";

export type FieldProps = {
  name: string;
  label: string;
  values: Data;
  change: (key: string, value: unknown, option?: Option) => void;
  errors?: Errors;
  required?: boolean;
  help?: string;
  placeholder?: string;
  type?: string;
  options?: readonly string[];
  master?: MasterKind;
  parent?: string;
  known?: Option[];
  remember?: (option: Option) => void;
  disabled?: boolean;
};
export function WizardField({
  name,
  label,
  values,
  change,
  errors = {},
  required,
  help = projectFieldHelp[name],
  placeholder,
  type = "text",
  options,
  master,
  parent,
  known,
  remember,
  disabled,
}: FieldProps) {
  const id = useId(),
    error = errors[name];
  const attr = {
    id,
    name,
    required,
    "aria-required": required || undefined,
    "aria-invalid": !!error,
    "aria-describedby": error ? id + "-error" : undefined,
    disabled,
  };
  return (
    <div className={styles.field} data-field={name}>
      <label htmlFor={id}>
        {label}
        {required ? (
          <span aria-hidden="true"> *</span>
        ) : (
          <small> (optional)</small>
        )}
        {help && <FieldHelp label={label}>{help}</FieldHelp>}
      </label>
      {master ? (
        <MasterSelect
          id={id}
          errorId={error ? id + "-error" : undefined}
          kind={master}
          label={label}
          parent={parent}
          disabled={disabled}
          value={values[name]}
          selected={known}
          onChange={(value, option) => {
            if (option) remember?.(option);
            change(name, value, option);
          }}
        />
      ) : options ? (
        <MaterialSelect
          {...attr}
          value={str(values[name])}
          onChange={(e) => change(name, e.target.value)}
        >
          <option value="">Choose {label.toLowerCase()}</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {name==="category"?projectDevelopmentLabel(o):o.replaceAll("_", " ")}
            </option>
          ))}
        </MaterialSelect>
      ) : type === "textarea" ? (
        <MaterialTextarea
          {...attr}
          rows={4}
          value={str(values[name])}
          placeholder={placeholder}
          onChange={(e) => change(name, e.target.value)}
        />
      ) : type==="number"&&["startingPrice","maximumPrice","price","premium","discount"].includes(name) ? (
        <PriceAmountInput {...attr} label={label} value={values[name]} currency={str(values.currency)||"INR"} placeholder="e.g. 1.5"
          onChange={value=>change(name,value===""?null:Number(value))} onCurrencyChange={value=>change("currency",value)} hint/>
      ) : (
        <MaterialInput
          {...attr}
          type={type}
          min={type === "number" ? 0 : undefined}
          step={type === "number" ? "any" : undefined}
          value={str(values[name])}
          placeholder={placeholder}
          maxLength={type === "text" ? 160 : undefined}
          onChange={(e) =>
            change(
              name,
              type === "number"
                ? e.target.value === ""
                  ? null
                  : Number(e.target.value)
                : e.target.value,
            )
          }
        />
      )}
      {error && (
        <small className={styles.error} id={id + "-error"} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
export function ProjectAreaField({values,change,errors={},known,remember}:Pick<FieldProps,"values"|"change"|"errors"|"known"|"remember">){
  const id=useId();
  return <div className={styles.field} data-field="projectArea"><label htmlFor={id}>Total project area <small>(optional)</small> <FieldHelp label="Total project area">Enter the total site area and select the unit used for that measurement.</FieldHelp></label>
    <div className={styles.areaControl}><MaterialInput id={id} type="number" min={0} step="any" value={str(values.projectArea)} placeholder="e.g. 5" aria-invalid={!!errors.projectArea} aria-describedby={errors.projectArea||errors.areaUnitId?id+"-error":undefined} onChange={event=>change("projectArea",event.target.value===""?null:Number(event.target.value))}/>
      <MasterSelect kind="AREA_UNIT" label="Project area unit" errorId={errors.areaUnitId?id+"-error":undefined} value={values.areaUnitId} selected={known} onChange={(value,option)=>{if(option)remember?.(option);change("areaUnitId",value);}}/></div>
    {(errors.projectArea||errors.areaUnitId)&&<small id={id+"-error"} role="alert" className={styles.error}>{errors.projectArea||errors.areaUnitId}</small>}
  </div>;
}
export function MoreDetails({
  children,
  title = "Add more details",
}: {
  children: ReactNode;
  title?: string;
}) {
  return (
    <details className={styles.more}>
      <summary>{title}</summary>
      <div className={styles.grid}>{children}</div>
    </details>
  );
}
export function ProjectCurrency({
  value,
  onChange,
  persisted,
}: {
  value: string;
  onChange: (currency: string) => void;
  persisted?: boolean;
}) {
  const { currency } = useLocationCurrency();
  // Browsing a different country must not silently reprice older records.
  if (persisted && value && value !== currency)
    return (
      <div className={styles.field}>
        <span>
          {
            new Intl.NumberFormat("en", { style: "currency", currency: value })
              .formatToParts(0)
              .find((p) => p.type === "currency")?.value
          }{" "}
          {value}
        </span>
        <small>Existing pricing currency retained.</small>
      </div>
    );
  return <LocationCurrency value={value} onChange={onChange} />;
}
