"use client";

import {googleMapsEmbedUrl} from "@/features/location/precise-location";
import styles from "./profiles.module.css";

type Point = {latitude: number; longitude: number};

/** Only mount this preview after the user confirms the work-location pin. */
export function GoogleWorkMap({point, onEdit,label="Work location"}: {point: Point; onEdit: () => void;label?:string}) {
  return <section className={styles.confirmedWorkMap} aria-label={`Confirmed ${label.toLowerCase()}`}>
    <header><h4>{label}</h4><button type="button" onClick={onEdit}>Edit location</button></header>
    <div className={styles.googleWorkMap}>
      <iframe title={`${label} on Google Maps`} src={googleMapsEmbedUrl(point)} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>
    </div>
  </section>;
}
