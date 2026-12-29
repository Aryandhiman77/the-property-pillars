"use client";
import {useId,useState} from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import {ImagePlus} from "lucide-react";
import {ImageUpload} from "@/features/dashboard/image-upload";
import type {MediaDrafts} from "@/features/dashboard/media-drafts";
import {requestId} from "@/lib/request-id";
import {FileDropzone} from "@/components/ui/file-dropzone";
import {WizardField} from "./wizard-fields";
import {str,type RecordDraft} from "./wizard-model";
import styles from "./wizard.module.css";

function group(category:unknown){return category==="Cover"?"Cover":["Interior","Sample flat"].includes(str(category))?"Interior":["Exterior","Exterior render","Actual site","Construction progress"].includes(str(category))?"Exterior":"Additional";}
export function ProjectPhotos({media,setMedia,drafts,busy,error,imageLimit}:{media:RecordDraft[];setMedia:(rows:RecordDraft[])=>void;drafts:MediaDrafts;busy:boolean;error?:string;imageLimit?:number}){
 const visible=media.filter(row=>!row.removed),[open,setOpen]=useState(false),[photo,setPhoto]=useState({title:"",url:""}),[message,setMessage]=useState("");
 const titleId=useId();
 function close(){if(photo.url)drafts.discard(photo.url);setPhoto({title:"",url:""});setMessage("");setOpen(false);}
 function add(){
  if(!photo.title.trim()||!photo.url){setMessage("Enter an image title and upload an image.");return;}
  if(visible.length>=30){setMessage("Choose up to 30 project images in total.");return;}
  setMedia([...media,{clientId:requestId(),category:"Other",caption:photo.title.trim(),alt:photo.title.trim(),url:photo.url,sortOrder:visible.length}]);
  setPhoto({title:"",url:""});setMessage("");setOpen(false);
 }
 function fields(row:RecordDraft){return <div className={styles.imageDetails}>
   {str(row.caption)&&<strong>{str(row.caption)}</strong>}
   {group(row.category)==="Additional"&&<Button type="button" disabled={busy} onClick={()=>setMedia(media.map(item=>item.clientId===row.clientId?{...item,removed:true}:item))}>Remove image</Button>}
 </div>;}
 return <section className={styles.card} data-field="media"><h2><ImagePlus size={20}/> Project photos</h2><p className={styles.hint}>Add a cover, interior and exterior photos. Images upload when you save this step.</p>
  <div className={styles.photoGroups}>{["Cover","Interior","Exterior"].map(category=>{
   const rows=visible.filter(row=>group(row.category)===category);
   return <section key={category} className={styles.photoGroup}><h3>{category} {category==="Cover"?"image":"images"}</h3>
    <ImageUpload label={category+" project images"} desktopLabel={"Drop "+category.toLowerCase()+" images or browse"} value={rows.map(row=>str(row.url)).join(", ")} maxFiles={category==="Cover"?1:30} remainingSlots={30-visible.length+(category==="Cover"?rows.length:0)} purpose="builderProjects:mediaUrls" drafts={drafts} disabled={busy}
      onChange={value=>{const urls=value?value.split(", "):[];setMedia([...media.map(row=>rows.includes(row)&&!urls.includes(str(row.url))?{...row,removed:true}:row),...urls.filter(url=>!rows.some(row=>row.url===url)).map((url,index)=>({clientId:requestId(),url,category,sortOrder:visible.length+index}))]);}}
      />
   </section>;
  })}</div>
  {[...new Set(visible.filter(row=>group(row.category)==="Additional").map(row=>str(row.category)))].map(category=><section key={category} className={styles.photoGroup}><h3>{category==="Other"?"Additional images":category+" images"}</h3><ImageUpload label={category+" project images"} value={visible.filter(row=>str(row.category)===category).map(row=>str(row.url)).join(", ")} maxFiles={30} purpose="builderProjects:mediaUrls" drafts={drafts} disabled={busy} reorderOnly onChange={()=>{}} renderImageField={url=>fields(visible.find(row=>row.url===url)!)}/></section>)}
  <Button type="button" disabled={busy||visible.length>=30} startIcon={<ImagePlus size={18}/>} onClick={()=>setOpen(true)}>Add image</Button>
  {error&&<p className={styles.error} role="alert">{error}</p>}
  <Dialog open={open} onClose={close} maxWidth="sm" fullWidth aria-labelledby={titleId}><DialogTitle id={titleId}>Add project image</DialogTitle><DialogContent><div className={styles.stack}>
   <WizardField name="title" label="Image title" values={photo} required placeholder="e.g. Clubhouse, swimming pool or lobby" change={(key,value)=>setPhoto(old=>({...old,[key]:str(value)}))}/>
   <FileDropzone label="Project image" accept="image/jpeg,image/png,image/webp" file={drafts.file(photo.url)} maxBytes={imageLimit} disabled={busy} onChange={file=>{
     if(photo.url) drafts.discard(photo.url);
     const url=drafts.stage(file,"builderProjects:mediaUrls");
     setPhoto(old=>({...old,url}));
   }}/>
   {message&&<p className={styles.error} role="alert">{message}</p>}
  </div></DialogContent><DialogActions><Button type="button" onClick={close}>Cancel</Button><Button type="button" variant="contained" onClick={add}>Add image</Button></DialogActions></Dialog>
 </section>;
}
