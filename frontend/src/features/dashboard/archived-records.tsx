"use client";
import {useEffect,useState} from "react";
import Pagination from "@mui/material/Pagination";
import Button from "@mui/material/Button";
import {Archive,RefreshCcw,RotateCcw} from "lucide-react";
import toast from "react-hot-toast";
import {MaterialInput,MaterialSelect} from "@/components/ui/material-fields";
import {LoadingRows} from "@/components/ui/loading-skeleton";
import {apiRequest} from "@/lib/api/client";
import {recordDate} from "@/features/projects/project-card";
import styles from "@/features/projects/projects.module.css";
import table from "./records-table.module.css";

type ArchivedRecord={id:string;title:string;collectionLabel:string;createdAt:string;updatedAt:string;archivedAt?:string;canRestore:boolean};
type Collection={key:string;label:string};
type Page={items:ArchivedRecord[];total:number;collections:Collection[]};
export function ArchivedRecords({locale}:{locale:string}){
  const [search,setSearch]=useState(""),[collection,setCollection]=useState(""),[page,setPage]=useState(1),[version,reload]=useState(0);
  const [data,setData]=useState<Page>(),[collections,setCollections]=useState<Collection[]>([]),[error,setError]=useState(""),[restoring,setRestoring]=useState("");
  useEffect(()=>{
    const controller=new AbortController();setData(undefined);setError("");
    const timer=setTimeout(()=>{void apiRequest<Page>("/workspace/archived?"+new URLSearchParams({page:String(page),search,collection}),{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted){setData(result);setCollections(result.collections??[]);}}).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});},180);
    return()=>{clearTimeout(timer);controller.abort();};
  },[search,collection,page,version]);
  async function restore(record:ArchivedRecord){
    if(restoring)return;setRestoring(record.id);
    try{const result=await apiRequest<{status:string}>("/workspace/archived/"+encodeURIComponent(record.id)+"/restore",{method:"POST",body:{updatedAt:record.updatedAt}});toast.success(result.status==="DRAFT"?"Restored as a private draft.":"Record restored.");if(page>1&&data?.items.length===1)setPage(n=>n-1);else reload(n=>n+1);}
    catch(failure){toast.error(failure instanceof Error?failure.message:"Could not restore the record.");}
    finally{setRestoring("");}
  }
  return <section className={`${styles.page} ${styles.workbench}`} aria-label="Archived records">
    <div className={table.heading}><div><h2>Archived</h2><p>Restore listings as private drafts. Review them before publishing again.</p></div><Button type="button" startIcon={<RefreshCcw size={16}/>} onClick={()=>reload(n=>n+1)}>Refresh</Button></div>
    <div className={table.filters}><label>Search archived records<MaterialInput type="search" placeholder="Search by record name" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><label>Record type<MaterialSelect value={collection} onChange={e=>{setCollection(e.target.value);setPage(1);}}><option value="">All record types</option>{collections.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}</MaterialSelect></label></div>
    {error?<p role="alert">{error}</p>:!data?<LoadingRows label="Loading archived records"/>:data.total===0?<div className={`${table.surface} ${table.empty}`}><Archive size={30}/><h3>No archived records</h3><p>{search||collection?"No records match these filters.":"Records you archive will appear here."}</p></div>:<>
      <p className={table.count}>{data.total} archived {data.total===1?"record":"records"}</p>
      <div className={table.surface}><div className={table.scroll} tabIndex={0} role="region" aria-label="Archived records table"><table className={table.table}><thead><tr><th>Record</th><th>Type</th><th>Created</th><th>Archived</th><th>Actions</th></tr></thead><tbody>{data.items.map(record=><tr key={record.id}><td><strong>{record.title}</strong></td><td>{record.collectionLabel}</td><td><time>{recordDate(record.createdAt,locale)}</time></td><td><time>{recordDate(record.archivedAt??record.updatedAt,locale)}</time></td><td>{record.canRestore?<Button type="button" startIcon={<RotateCcw size={15}/>} disabled={Boolean(restoring)} onClick={()=>void restore(record)}>{restoring===record.id?"Restoring…":"Restore"}</Button>:<small>Owner access required</small>}</td></tr>)}</tbody></table></div></div>
      {data.total>20&&<Pagination aria-label="Archived records pages" count={Math.ceil(data.total/20)} page={page} onChange={(_,value)=>setPage(value)} sx={{mt:3}}/>}
    </>}
  </section>;
}
