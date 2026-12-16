"use client";
import {useId,useState} from "react";
import {Info} from "lucide-react";
import Popover from "@mui/material/Popover";
export function FieldHelp({label,children}:{label:string;children:React.ReactNode}){
  const id=useId(),[anchor,setAnchor]=useState<HTMLButtonElement|null>(null);
  return <><button type="button" aria-label={"About "+label} aria-expanded={Boolean(anchor)} aria-controls={anchor?id:undefined}
    onClick={e=>{e.preventDefault();setAnchor(e.currentTarget);}} style={{display:"inline-flex",verticalAlign:"middle",border:0,background:"none",color:"#247b91",padding:4,cursor:"pointer"}}><Info size={17}/></button>
    <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={()=>setAnchor(null)} anchorOrigin={{vertical:"bottom",horizontal:"left"}}
      slotProps={{paper:{id,role:"dialog","aria-label":label,style:{padding:16,maxWidth:310,fontSize:14,lineHeight:1.6}}}}>{children}</Popover></>;
}

