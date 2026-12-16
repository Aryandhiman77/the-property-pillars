"use client";
import Image from "next/image";
import Button from "@mui/material/Button";
import {ArrowUpRight, Building2, CalendarDays, Layers3, LoaderCircle, MapPin, Trash2} from "lucide-react";
import type {Row, Values} from "./editor-fields";
import styles from "./projects.module.css";
import {imageSource} from "@/lib/image-source";

export function recordDate(value: unknown, locale: string) {
  const date = new Date(String(value ?? ""));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(locale, {day: "numeric", month: "short", year: "numeric"});
}
export function ProjectStatus({value}: {value: string}) {
  const tone = /^(PUBLISHED|APPROVED|COMPLETED)$/.test(value) ? "success" : /REJECTED|SUSPENDED/.test(value) ? "danger" : /SUBMITTED|REVIEW|CHANGES/.test(value) ? "warning" : value === "DRAFT" ? "info" : "neutral";
  return <span className={styles.statusBadge} data-tone={tone}>{value.toLowerCase().replaceAll("_", " ")}</span>;
}
export function ProjectCard({record, locale, inventory, archiving, open, archive}: {
  record: Row; locale: string; inventory: boolean; archiving: boolean; open: () => void; archive: () => void;
}) {
  const cover = imageSource((record.media as {url: string}[] | undefined)?.[0]?.url);
  const name = String(record.name || record.title || "Untitled project");
  return <article className={styles.projectCard} aria-label={name}>
    <div className={styles.cardCover}>
      <Building2 size={48} aria-hidden="true"/>
      {cover && <Image src={cover} alt={name} fill sizes="(max-width: 650px) 100vw, 420px" unoptimized onError={event => {event.currentTarget.style.display = "none";}}/>}
      <div className={styles.cardBadges}><ProjectStatus value={String(record.moderation)}/><ProjectStatus value={String(record.publication)}/></div>
    </div>
    <div className={styles.cardBody}>
      <h3>{name}</h3>
      <p className={styles.cardLocation}><MapPin size={15}/>{String(record.cityName || "Location not added yet")}</p>
      <div className={styles.cardFacts}><span><Layers3 size={15}/>{Number((record._count as Values | undefined)?.units ?? 0)} tracked units</span>
        {Boolean(record.constructionStatus) && <span>{String(record.constructionStatus).toLowerCase().replaceAll("_", " ")}</span>}</div>
      <div className={styles.cardDates}><CalendarDays size={15}/><div><span>Created <time dateTime={String(record.createdAt ?? "")}>{recordDate(record.createdAt, locale)}</time></span>
        <span>Updated <time dateTime={String(record.updatedAt ?? "")}>{recordDate(record.updatedAt, locale)}</time></span></div></div>
      <div className={styles.cardActions}>
        <Button type="button" className={styles.openProject} onClick={open} endIcon={<ArrowUpRight size={16}/>}>{inventory ? "Manage units" : "Open project"}</Button>
        {record.moderation !== "ARCHIVED" && <Button type="button" className={styles.archiveProject} disabled={archiving} onClick={archive}
          title="Archive this project" startIcon={archiving ? <LoaderCircle size={15} className={styles.cardSpinner}/> : <Trash2 size={15}/>}>{archiving ? "Archiving…" : "Delete"}</Button>}
      </div>
    </div>
  </article>;
}
