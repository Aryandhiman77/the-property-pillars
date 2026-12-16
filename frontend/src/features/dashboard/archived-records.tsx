"use client";
import {useEffect, useState} from "react";
import Pagination from "@mui/material/Pagination";
import Button from "@mui/material/Button";
import {Archive, CalendarDays, RefreshCcw} from "lucide-react";
import {MaterialInput} from "@/components/ui/material-fields";
import {LoadingRows} from "@/components/ui/loading-skeleton";
import {apiRequest} from "@/lib/api/client";
import {recordDate, ProjectStatus} from "@/features/projects/project-card";
import styles from "@/features/projects/projects.module.css";

type Record = {id:string;title:string;collectionLabel:string;createdAt:string;updatedAt:string;archivedAt?:string};
export function ArchivedRecords({locale}: {locale:string}) {
  const [search,setSearch]=useState(""),[page,setPage]=useState(1),[version,reload]=useState(0);
  const [data,setData]=useState<{items:Record[];total:number}>(),[error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();setData(undefined);setError("");
    const timer=setTimeout(()=>{void apiRequest<{items:Record[];total:number}>("/workspace/archived?"+new URLSearchParams({page:String(page),search}),{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setData(result);}).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});},180);
    return()=>{clearTimeout(timer);controller.abort();};
  },[search,page,version]);
  return <section className={`${styles.page} ${styles.workbench}`} aria-label="Archived records">
    <div className={styles.heading}><div><h2>Archived</h2><p>All your archived records, kept together for reference.</p></div>
      <Button type="button" startIcon={<RefreshCcw size={16}/>} onClick={()=>reload(n=>n+1)}>Refresh</Button></div>
    <div className={styles.filters}><label>Search archived records<MaterialInput type="search" placeholder="Search by record name" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label></div>
    {error?<p role="alert">{error}</p>:!data?<LoadingRows label="Loading archived records"/>:data.total===0?<div className={styles.panel}><Archive size={30}/><h3>No archived records</h3><p>Records you archive will appear here.</p></div>:<>
      <p>{data.total} archived {data.total===1?"record":"records"}</p>
      <div className={styles.projectCards}>{data.items.map(record=><article className={styles.projectCard} key={record.id}><div className={styles.cardBody}>
        <div className={styles.cardFacts}><span><Archive size={15}/>{record.collectionLabel}</span><ProjectStatus value="ARCHIVED"/></div><h3>{record.title}</h3>
        <div className={styles.cardDates}><CalendarDays size={15}/><div><span>Created {recordDate(record.createdAt,locale)}</span><span>Archived {recordDate(record.archivedAt??record.updatedAt,locale)}</span></div></div>
      </div></article>)}</div>
      {data.total>20&&<Pagination aria-label="Archived records pages" count={Math.ceil(data.total/20)} page={page} onChange={(_,value)=>setPage(value)} sx={{mt:3}}/>}
    </>}
  </section>;
}
