"use client";

import {useCallback,useEffect, useId, useRef, useState, type ReactNode} from "react";
import {useLocale} from "next-intl";
import {discoveryUxLabels} from "@/i18n/discovery-ux-labels";
import Link from "next/link";
import {SlidersHorizontal, X} from "lucide-react";
import styles from "./filter-container.module.css";

export function FilterContainer({count = 0, reset, resetHref, children, className = "", title = "Filters"}: {
  count?: number; reset?: () => void; resetHref?: string; children: ReactNode; className?: string; title?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null), panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const trigger=useRef<HTMLButtonElement>(null);
  const [mobile, setMobile] = useState(false), [opened, setOpened] = useState(false),[isOpen,setIsOpen]=useState(false);
  const labels=discoveryUxLabels(useLocale());
  const show=useCallback(()=>{setOpened(true);setIsOpen(true);},[]);
  useEffect(()=>{if(mobile&&isOpen&&!dialog.current?.open)dialog.current?.showModal();},[mobile,isOpen]);
  useEffect(() => {
    const query = matchMedia("(max-width:900px)");
    const sync = () => {if (!query.matches) dialog.current?.close(); setMobile(query.matches);};
    sync(); query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (mobile) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (panel.current) panel.current.style.setProperty("--filter-available-height", Math.max(140, innerHeight - Math.max(0, panel.current.getBoundingClientRect().top) - 12) + "px");
    };
    const schedule = () => {if (!frame) frame = requestAnimationFrame(update);};
    update();
    const observer = new ResizeObserver(schedule);
    if (panel.current) observer.observe(panel.current);
    window.addEventListener("scroll", schedule, {passive: true}); window.addEventListener("resize", schedule);
    return () => {cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule);};
  }, [mobile]);
  useEffect(()=>{
    if(!mobile)return;
    const open=()=>show();
    const controls=document.querySelector("[data-listing-controls]")??trigger.current;
    let frame=0,shifted=false;
    const publish=()=>window.dispatchEvent(new CustomEvent("tpp:listing-filters-position",{detail:{available:true,shifted,count}}));
    // Showing the header search changes its height. Keep a wider return threshold
    // so that layout change cannot immediately move the controls across the same edge.
    const update=()=>{frame=0;if(!controls)return;const bottom=controls.getBoundingClientRect().bottom;const next=shifted?bottom<200:bottom<=120;if(next!==shifted){shifted=next;publish();}};
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    const observer=new ResizeObserver(schedule);
    if(controls)observer.observe(controls);
    const header=document.querySelector(".market-header");if(header)observer.observe(header);
    publish();update();
    window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule);
    window.addEventListener("tpp:open-listing-filters",open);
    return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener("scroll",schedule);window.removeEventListener("resize",schedule);window.removeEventListener("tpp:open-listing-filters",open);window.dispatchEvent(new CustomEvent("tpp:listing-filters-position",{detail:{available:false,shifted:false,count:0}}));};
  },[mobile,count,show]);
  const content = <div ref={panel} className={`${className} ${styles.panel}`} data-filter-container>
    <header className={styles.heading}><strong role="heading" aria-level={2}><SlidersHorizontal size={15} aria-hidden="true"/>{title}{count > 0 && <small>({count})</small>}</strong>
      {resetHref ? <Link href={resetHref}>Clear all</Link> : <button type="button" onClick={reset}>Clear all</button>}
      {mobile && <button type="button" aria-label="Close filters" onClick={() => dialog.current?.close()}><X size={18}/></button>}
    </header>
    <div className={styles.content} data-filter-content tabIndex={0} aria-label={`${title} options`}>{children}</div>
    {mobile&&<footer className={styles.footer}><small>{labels.automatic}</small><button type="button" onClick={()=>dialog.current?.close()}>{labels.viewResults}</button></footer>}
  </div>;
  return mobile ? <><button data-default-filter-trigger ref={trigger} type="button" className={styles.trigger} aria-controls={id} aria-expanded={isOpen} onClick={show}><SlidersHorizontal size={16}/>{title}{count > 0 ? ` (${count})` : ""}</button>
    <dialog ref={dialog} id={id} className={styles.drawer} aria-label="Listing filters" onClose={()=>setIsOpen(false)} onClick={event => {if (event.target === dialog.current) dialog.current.close();}}>{opened && content}</dialog></> : content;
}
