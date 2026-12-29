"use client";

import {useState} from "react";
import {FieldHelp} from "@/components/ui/field-help";
import {WorkLocationMaps} from "./work-location-maps";
import styles from "./profiles.module.css";

export type WorkLocationPoint = {latitude: number; longitude: number; accuracy?: number};

/** Deliberately uses the free map, independently of the guarded Google SDK. */
export function FreeWorkPinEditor({point, onSelect, onClose,label="Work location",showAccuracy=true}: {
  label?:string;
  showAccuracy?:boolean;
  point: WorkLocationPoint;
  onSelect: (point: WorkLocationPoint) => void;
  onClose?: () => void;
}) {
  const [draft, setDraft] = useState(point);
  return <section className={styles.freePinEditor} aria-label={`Adjust ${label.toLowerCase()}`}>
    <header>
      <h4>Adjust your {label.toLowerCase()} <FieldHelp label={`Adjust ${label.toLowerCase()}`}>Tap the correct spot on the map or drag the pin. Choose “Use this location” to apply it, or Cancel to discard this adjustment. Check the address fields separately before saving.</FieldHelp></h4>
      {showAccuracy && point.accuracy !== undefined && <p role="status">Approximate device location: ±{Math.ceil(point.accuracy)} m. Confirm the correct spot before using it.</p>}
      <p>Tap the exact spot or drag the pin, then choose Use this location.</p>
    </header>
    <WorkLocationMaps point={draft} onSelect={setDraft}/>
    <div className={styles.pinEditorActions}>
      <button type="button" onClick={() => {setDraft(point); onClose?.();}}>Cancel</button>
      <button type="button" onClick={() => onSelect(draft)}>Use this location</button>
    </div>
  </section>;
}
