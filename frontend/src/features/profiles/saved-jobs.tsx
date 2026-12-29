"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import MuiButton from "@mui/material/Button";
import { useState, useEffect } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api/client";
import {MaterialInput,MaterialSelect} from "@/components/ui/material-fields";
import {LoadingRows} from "@/components/ui/loading-skeleton";
import {Bookmark,ArrowUpRight,Trash2} from "lucide-react";
import Pagination from "@mui/material/Pagination";
import styles from "@/features/dashboard/records-table.module.css";
type Job = { id: string; title: string; status: string };
export function SavedJobs({ locale }: { locale: string }) {
  const [search,setSearch]=useState(""),[status,setStatus]=useState(""),[page,setPage]=useState(1);
  const [jobs, setJobs] = useState<Job[]>([]),
    [saved, setSaved] = useState<Job[]>([]),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(true),
    [v, reload] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    Promise.all([
      apiRequest<Job[]>("/profiles/saved-jobs", { signal: c.signal }),
      apiRequest<Job[]>("/public/jobs?limit=20", { signal: c.signal }),
    ])
      .then(([list, open]) => {
        if(c.signal.aborted)return;
        setSaved(list);
        setJobs(open);
        fail("");
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [v]);
  async function toggle(id: string, remove: boolean) {
    setBusy(true);
    try {
      await apiRequest("/profiles/saved-jobs/" + encodeURIComponent(id), {
        method: remove ? "DELETE" : "PUT",
      });
      setPage(1);
      reload((i) => i + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Save failed");
      setBusy(false);
    }
  }
  function row(j: Job, remove: boolean) {
    return (
      <tr key={j.id}><td>
        {j.status === "PUBLISHED" ? (
          <Link href={localePrefix(locale) + "/jobs/" + encodeURIComponent(j.id)}>{j.title}</Link>
        ) : (
          <strong>{j.title}</strong>
        )}</td><td>{j.status==="PUBLISHED"?"Open":"Closed"}</td><td><div className={styles.actions}>
        {j.status==="PUBLISHED"&&<MuiButton component={Link} href={localePrefix(locale)+"/jobs/"+encodeURIComponent(j.id)} endIcon={<ArrowUpRight size={15}/>}>View job</MuiButton>}
        <MuiButton type="button" startIcon={remove?<Trash2 size={15}/>:<Bookmark size={15}/>} disabled={busy} onClick={() => void toggle(j.id, remove)}>
          {remove ? "Remove" : "Save job"}
        </MuiButton>
      </div></td></tr>
    );
  }
  const filtered=saved.filter(job=>job.title.toLocaleLowerCase().includes(search.toLocaleLowerCase())&&(!status||(status==="open")=== (job.status==="PUBLISHED")));
  const currentPage=Math.min(page,Math.max(1,Math.ceil(filtered.length/10)));
  function jobTable(items:Job[],remove:boolean,label:string){return <div className={styles.surface}><div className={styles.scroll} role="region" aria-label={label} tabIndex={0}><table className={styles.table}><thead><tr><th>Job</th><th>Status</th><th>Actions</th></tr></thead><tbody>{items.map(job=>row(job,remove))}</tbody></table></div></div>;}
  return (
    <section aria-label="Saved jobs">
      <div className={styles.heading}><div><h2>Saved jobs</h2><p>Keep track of roles you are interested in. Open a job to apply with your résumé.</p></div><MuiButton component={Link} href={localePrefix(locale)+"/jobs"} variant="contained" endIcon={<ArrowUpRight size={16}/>}>Find jobs</MuiButton></div>
      <div className={styles.filters}><label>Search saved jobs<MaterialInput type="search" placeholder="Search by job title" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><label>Availability<MaterialSelect value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All jobs</option><option value="open">Open jobs</option><option value="closed">Closed jobs</option></MaterialSelect></label></div>
      {error && <p role="alert">{error}</p>}
      {busy?<LoadingRows label="Loading saved jobs"/>:<><p className={styles.count}>{filtered.length} saved {filtered.length===1?"job":"jobs"}</p>{filtered.length?jobTable(filtered.slice((currentPage-1)*10,currentPage*10),true,"Saved jobs table"):<div className={`${styles.surface} ${styles.empty}`}><Bookmark size={28}/><h3>{saved.length?"No matching saved jobs":"No saved jobs yet"}</h3><p>{saved.length?"Try a different search or availability filter.":"Save jobs from the job directory to find them here."}</p></div>}{filtered.length>10&&<Pagination sx={{my:2}} page={currentPage} count={Math.ceil(filtered.length/10)} onChange={(_,value)=>setPage(value)} aria-label="Saved jobs pages"/>}
      {jobs.some(job=>!saved.some(s=>s.id===job.id))&&<><div className={styles.heading} style={{marginTop:28}}><h3>Discover open jobs</h3><MuiButton component={Link} href={localePrefix(locale)+"/jobs"}>View all jobs</MuiButton></div>{jobTable(jobs.filter(job=>!saved.some(s=>s.id===job.id)),false,"Discover jobs table")}</>}</>}
    </section>
  );
}
