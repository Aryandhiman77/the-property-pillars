"use client";
import {useId,useRef,useState} from "react";
import {FileUp,FileCheck2} from "lucide-react";
import css from "./file-dropzone.module.css";

export function FileDropzone({label,accept,file,onChange,disabled=false,maxBytes}:{label:string;accept:string;file?:File;onChange:(file:File)=>void;disabled?:boolean;maxBytes?:number|((file:File)=>number|undefined)}){
  const input=useRef<HTMLInputElement>(null),id=useId();
  const [error,setError]=useState("");
  function choose(next?:File){
    if(!next||disabled)return;
    const allowed=accept.split(",").some(type=>type.startsWith(".")?next.name.toLowerCase().endsWith(type):type===next.type);
    if(!allowed){setError("Choose a supported file: "+accept);return;}
    const limit=typeof maxBytes==="function"?maxBytes(next):maxBytes;
    if(limit&&next.size>limit){setError(`Choose a file up to ${Math.round(limit/1048576)} MB.`);return;}
    setError("");onChange(next);
  }
  return <div className={css.field}>
    <button type="button" className={css.dropzone} disabled={disabled} aria-label={"Upload "+label} aria-describedby={id} onClick={()=>input.current?.click()}
      onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect=disabled?"none":"copy";}}
      onDrop={event=>{event.preventDefault();if(event.dataTransfer.files.length>1){setError("Choose one file at a time.");return;}choose(event.dataTransfer.files[0]);}}>
      {file?<FileCheck2 size={27} aria-hidden="true"/>:<FileUp size={27} aria-hidden="true"/>}
      <strong>{label}</strong><span>{file?file.name:"Drop a file here or click to browse"}</span>
      <small id={id}>{file?"Ready to upload on save":accept.includes("image")?accept.includes("pdf")?"PDF, JPEG, PNG or WebP":"JPEG, PNG or WebP":"PDF document"}</small>
    </button>
    <input ref={input} hidden type="file" accept={accept} aria-label={label+" file"} disabled={disabled} onChange={event=>{choose(event.target.files?.[0]);event.target.value="";}}/>
    {error&&<small role="alert" className={css.error}>{error}</small>}
  </div>;
}
