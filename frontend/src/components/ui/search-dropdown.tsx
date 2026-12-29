"use client";
import {useId,useRef,useState,useEffect,type ReactNode} from "react";
import Popover from "@mui/material/Popover";
import {ChevronDown,Check,Search} from "lucide-react";
import styles from "./search-dropdown.module.css";

export type SearchChoice={value:string;label:string};
export function SearchDropdown({id,name,label,value,selectedLabel,options,onChange,query,onQueryChange,onOpen,loading=false,failed=false,onRetry,onLoadMore,hasMore=false,disabled=false,invalid,describedBy,freeText=false,placeholder="Select an option",renderOption}:{
  id?:string;name?:string;label:string;value:string;selectedLabel?:string;options:SearchChoice[];onChange:(value:string)=>void;
  query?:string;onQueryChange?:(value:string)=>void;onOpen?:()=>void;loading?:boolean;failed?:boolean;onRetry?:()=>void;
  onLoadMore?:()=>void;hasMore?:boolean;disabled?:boolean;invalid?:boolean;describedBy?:string;freeText?:boolean;placeholder?:string;
  renderOption?:(choice:SearchChoice)=>ReactNode;
}){
  const generated=useId(),panelId=generated+"-panel",[anchor,setAnchor]=useState<HTMLButtonElement|null>(null);
  const [localQuery,setLocalQuery]=useState(""),[active,setActive]=useState(0),scrollArea=useRef<HTMLDivElement>(null),sentinel=useRef<HTMLDivElement>(null);
  const term=query??localQuery;
  const choices=onQueryChange?options:options.filter(o=>o.label.toLowerCase().includes(term.toLowerCase()));
  const selected=selectedLabel??options.find(o=>o.value===value)?.label??value;
  const open=Boolean(anchor);
  useEffect(()=>setActive(current=>Math.max(0,Math.min(current,choices.length-1))),[choices.length]);
  function show(element:HTMLButtonElement){setAnchor(element);setLocalQuery("");setActive(0);onOpen?.();}
  useEffect(()=>{
    const root=scrollArea.current,target=sentinel.current;
    if(!open||!root||!target||loading||!hasMore||!onLoadMore||failed)return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))onLoadMore();},{root,rootMargin:"60px"});
    observer.observe(target);return()=>observer.disconnect();
  },[open,loading,hasMore,onLoadMore,failed,choices.length]);
  function changeQuery(text:string){setActive(0);if(onQueryChange)onQueryChange(text);else setLocalQuery(text);}
  function choose(choice:SearchChoice){onChange(choice.value);setAnchor(null);setLocalQuery("");}
  return <div className={styles.root}>
    {name&&<input type="hidden" name={name} value={value}/>}
    <button id={id} type="button" role="combobox" aria-label={label} aria-expanded={open} aria-controls={open?panelId:undefined} aria-haspopup="listbox"
      aria-invalid={invalid||undefined} aria-describedby={describedBy} disabled={disabled} className={styles.trigger}
      onClick={e=>show(e.currentTarget)} onKeyDown={event=>{if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();show(event.currentTarget);}}}>
      <span>{selected||placeholder}</span><ChevronDown size={17}/></button>
    <Popover open={open} anchorEl={anchor} container={anchor?.closest("dialog")??undefined} onClose={()=>setAnchor(null)} anchorOrigin={{vertical:"bottom",horizontal:"left"}}
      slotProps={{paper:{className:styles.panel,style:{width:anchor?.offsetWidth,minWidth:Math.min(280,typeof window==="undefined"?280:window.innerWidth-32)}}}}>
      <div className={styles.search}><Search size={16}/><input autoFocus type="search" aria-label={"Search "+label} placeholder={"Search "+label.toLowerCase()}
        value={term} onChange={e=>changeQuery(e.target.value)} role="combobox" aria-expanded={open} aria-controls={panelId} aria-autocomplete="list" aria-activedescendant={choices[active]?panelId+"-"+active:undefined}
        onKeyDown={e=>{
          if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();const index=Math.max(0,Math.min(choices.length-1,active+(e.key==="ArrowDown"?1:-1)));setActive(index);document.getElementById(panelId+"-"+index)?.scrollIntoView({block:"nearest"});}
          if(!term&&(e.key==="Home"||e.key==="End")){e.preventDefault();const index=e.key==="Home"?0:Math.max(0,choices.length-1);setActive(index);document.getElementById(panelId+"-"+index)?.scrollIntoView({block:"nearest"});}
          if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setAnchor(null);}
          if(e.key==="Enter"){e.preventDefault();if(choices[active])choose(choices[active]);else if(freeText&&term.trim())choose({value:term.trim(),label:term.trim()});}
        }}/></div>
      <div className={styles.scroll} ref={scrollArea} onScroll={event=>{
        const list=event.currentTarget;
        if(!loading&&!failed&&hasMore&&list.scrollHeight-list.scrollTop-list.clientHeight<70)onLoadMore?.();
      }}>
        <ul role="listbox" id={panelId} aria-label={label}>
          {choices.map((choice,index)=><li key={choice.value} role="presentation">
            <button type="button" role="option" id={panelId+"-"+index} aria-selected={value===choice.value} tabIndex={-1} data-active={active===index||undefined} onPointerMove={()=>setActive(index)} onClick={()=>choose(choice)}><span className={styles.optionLabel}>{renderOption?renderOption(choice):choice.label}</span>{value===choice.value&&<Check size={15}/>}</button>
          </li>)}
        </ul>
        {freeText&&term.trim()&&!choices.some(o=>o.value.toLowerCase()===term.trim().toLowerCase())&&<button type="button" className={styles.custom} onClick={()=>choose({value:term.trim(),label:term.trim()})}>Use “{term.trim()}”</button>}
        {loading&&<p role="status">Loading options…</p>}
        {!loading&&!failed&&!choices.length&&<p role="status">No matching options.</p>}
        {failed&&<p role="alert">Could not load options. <button type="button" onClick={onRetry}>Retry</button></p>}
        <div ref={sentinel} aria-hidden="true" style={{height:1}}/>
      </div>
    </Popover>
  </div>;
}

