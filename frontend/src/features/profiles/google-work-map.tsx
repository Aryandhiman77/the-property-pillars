"use client";

import {googleMapsEmbedUrl} from "@/features/location/precise-location";
import {FieldHelp} from "@/components/ui/field-help";
import styles from "./profiles.module.css";

type Point = {latitude: number; longitude: number};

/** Only mount this preview after the user confirms the work-location pin. */
export function GoogleWorkMap({point, onEdit,label="Work location",showTitle=true}: {point: Point; onEdit: () => void;label?:string;showTitle?:boolean}) {
  return <section className={styles.confirmedWorkMap} aria-label={`Confirmed ${label.toLowerCase()}`}>
    <header style={showTitle?undefined:{justifyContent:"flex-end"}}>{showTitle&&<h4>{label} <FieldHelp label={label}>This preview shows the confirmed map pin. Choose “Edit location” to adjust it. Updating the written address alone does not move the pin; save your changes after confirming the location.</FieldHelp></h4>}<button type="button" onClick={onEdit}>Edit location</button></header>
    <div className={styles.googleWorkMap}>
      <iframe title={`${label} on Google Maps`} src={googleMapsEmbedUrl(point)} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>
    </div>
  </section>;
}
