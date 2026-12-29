"use client";

import {useState} from "react";
import MuiButton from "@mui/material/Button";
import {Download,FileUp} from "lucide-react";
import {MaterialInput,MaterialTextarea} from "@/components/ui/material-fields";
import {apiRequest} from "@/lib/api/client";
import styles from "./category-import.module.css";

type Plan={rows:{row:number;name:string;code:string;active:boolean;sortOrder:number;action:string}[];errors:{row:number;message:string}[];created:number;updated:number;applied:boolean;versions:Record<string,string>;deactivations:{code:string;descendants:number;legacyCandidates:number;references:{label:string;count:number}[]}[]};
const sample='name,code,sortOrder,active\nRecycled aggregates,RECYCLED_AGGREGATES,10,true\n';
export function MaterialCategoryImport({onImported}:{onImported:()=>void}){
  const [csv,setCsv]=useState(""),[plan,setPlan]=useState<Plan|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [acknowledged,setAcknowledged]=useState(false);
  function change(text:string){setCsv(text);setPlan(null);setError("");setAcknowledged(false);}
  async function run(mode:"preview"|"apply"){
    if(busy)return;setBusy(true);setError("");
    try{const result=await apiRequest<Plan>("/material-catalog/categories/import",{method:"POST",body:{csv,mode,...(mode==="apply"?{versions:plan?.versions,acknowledgeDependencies:acknowledged}:{})}});setPlan(result);if(mode==="preview")setAcknowledged(false);if(result.applied)onImported();}
    catch(error){setError(error instanceof Error?error.message:"Could not import categories.");}
    finally{setBusy(false);}
  }
  return <details className={styles.importer}><summary><FileUp size={18}/>Bulk import categories (CSV)</summary>
    <p>Import up to 500 categories. Matching codes update existing categories; other codes create new ones. Only the name column is required. Preview the changes before importing.</p>
    <div className={styles.actions}><MuiButton type="button" variant="outlined" onClick={()=>{
      const url=URL.createObjectURL(new Blob([sample],{type:"text/csv;charset=utf-8"})),link=document.createElement("a");
      link.href=url;link.download="material-categories-template.csv";link.click();URL.revokeObjectURL(url);
    }}><Download size={16}/>Download CSV template</MuiButton>
    <label>Upload CSV<MaterialInput type="file" accept=".csv,text/csv" disabled={busy} onChange={async event=>{
      const file=event.target.files?.[0];event.target.value="";if(!file)return;
      if(file.size>250000){change("");setError("Choose a CSV file smaller than 250 KB.");return;}
      try{change(await file.text());}catch{change("");setError("Could not read this CSV file. Please choose it again.");}
    }}/></label></div>
    <label className={styles.csv}>CSV content<MaterialTextarea aria-label="Category CSV content" rows={6} maxLength={250000} placeholder={sample} value={csv} disabled={busy} onChange={event=>change(event.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}
    <div className={styles.actions}><MuiButton type="button" variant="outlined" disabled={busy||!csv.trim()} onClick={()=>void run("preview")}>{busy?"Processing…":"Preview import"}</MuiButton>
      {plan&&!plan.applied&&!plan.errors.length&&<MuiButton type="button" variant="contained" disabled={busy||!!plan.deactivations?.length&&!acknowledged} onClick={()=>void run("apply")}>Import {plan.rows.length} {plan.rows.length===1?"category":"categories"}</MuiButton>}</div>
    {!!plan?.deactivations?.length&&!plan.applied&&<div><h4>Review deactivations</h4><ul>{plan.deactivations.map(row=><li key={row.code}>{row.code}: {row.descendants} child entries, {row.legacyCandidates} possible legacy references; {row.references.map(reference=>reference.label+": "+reference.count).join(", ")||"no direct links"}.</li>)}</ul><label><MaterialInput type="checkbox" checked={acknowledged} onChange={event=>setAcknowledged(event.target.checked)}/> I reviewed the references. Existing records will be retained and child selections may become unavailable.</label></div>}
    {plan&&<><p role="status">{plan.applied?"Import complete: ":"Preview: "}{plan.created} new · {plan.updated} updated{plan.errors.length?` · ${plan.errors.length} errors`:""}</p>
      {plan.errors.length>0&&<ul className={styles.errors} role="alert">{plan.errors.map((issue,index)=><li key={index}>Row {issue.row}: {issue.message}</li>)}</ul>}
      <div className={styles.table}><table><thead><tr><th>Row</th><th>Name</th><th>Code</th><th>Status</th><th>Action</th></tr></thead><tbody>{plan.rows.map(row=><tr key={row.row}><td>{row.row}</td><td>{row.name}</td><td>{row.code}</td><td>{row.active?"Active":"Inactive"}</td><td>{row.action}</td></tr>)}</tbody></table></div>
    </>}
  </details>;
}
