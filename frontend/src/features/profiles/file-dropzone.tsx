"use client";
import {useAccountStep} from "./account-step";
import {useEffect, useId, useState} from "react";
import {ImagePlus, FileUp} from "lucide-react";
import Image from "next/image";
import styles from "./profiles.module.css";

export function ProfileFileDropzone({label, accept, saved, file, onChange, error, cover=false}: {
  label:string; accept:string; saved?:string; file?:File; onChange:(file:File)=>void; error?:string; cover?:boolean;
}) {
  const id=useId();
  const step=useAccountStep();
  const [preview,setPreview]=useState("");
  useEffect(()=>{
    if (!file?.type.startsWith("image/")) {setPreview("");return;}
    const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);
  },[file]);
  const image=preview||(!accept.includes(".pdf")?saved:undefined)||(cover?(step?.role==="BUYER"?"/images/daylight/banners/properties.webp":"/images/profile-cover-placeholder.svg"):undefined);
  return <div className={styles.fileField} data-cover={cover||undefined}>
    <label htmlFor={id} className={styles.fileDropzone} data-cover={cover||undefined}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const next=e.dataTransfer.files[0];if(next)onChange(next);}}>
      {image ? <Image src={image} alt={label+" preview"} fill sizes={cover?"(max-width: 700px) 100vw, 600px":"180px"} unoptimized/> : accept.includes(".pdf") ? <FileUp aria-hidden="true"/> : <ImagePlus aria-hidden="true"/>}
      <span>{file ? file.name : cover?"Edit cover":label}</span><small>{file ? "Ready to save" : "Drop a file or tap to browse"}</small>
      <input id={id} type="file" accept={accept} aria-label={label} aria-describedby={cover?id+"-dimensions":undefined} onChange={e=>{const next=e.target.files?.[0];if(next)onChange(next);e.target.value="";}}/>
    </label>
    {cover&&<small id={id+"-dimensions"} className={styles.coverHelp}>Recommended size: <strong>1200 × 400 px</strong> (3:1 landscape).</small>}
    {!file && saved && <a href={saved} target="_blank" rel="noreferrer">View saved file</a>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
