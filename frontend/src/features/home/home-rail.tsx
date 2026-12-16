"use client";

import {useLayoutEffect, useRef, useState, type ReactNode} from "react";
import {listingNavigationEvent,railPosition,saveRailPosition} from "@/lib/listing-navigation";
import {ChevronLeft, ChevronRight} from "lucide-react";
import styles from "./home-sections.module.css";

export function HomeRail({children, className = "", label, stateKey=label,headerControls=false}: {children: ReactNode; className?: string; label: string;stateKey?:string; headerControls?:boolean}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({previous: false, next: false});
  useLayoutEffect(() => {
    const rail = ref.current;
    if (!rail) return;
    const measure = () => {
      const offset = Math.abs(rail.scrollLeft);
      const previous = offset > 3;
      const next = offset < rail.scrollWidth - rail.clientWidth - 3;
      setEdges((current) => current.previous === previous && current.next === next ? current : {previous, next});
    };
    const path=window.location.pathname+window.location.search;
    const restore=()=>{if(path===window.location.pathname+window.location.search){rail.scrollLeft=railPosition(stateKey);measure();}};
    const scroll=()=>{measure();if(path===window.location.pathname+window.location.search)saveRailPosition(stateKey,rail.scrollLeft);};
    restore();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    for (const item of Array.from(rail.children)) observer.observe(item);
    rail.addEventListener("scroll", scroll, {passive: true});
    window.addEventListener('popstate',restore);window.addEventListener(listingNavigationEvent,restore);
    document.addEventListener('click',scroll,true);
    measure();
    return () => {observer.disconnect(); rail.removeEventListener("scroll", scroll);window.removeEventListener('popstate',restore);window.removeEventListener(listingNavigationEvent,restore);document.removeEventListener('click',scroll,true);};
  }, [children,stateKey]);

  function move(direction: number) {
    const rail = ref.current;
    if (!rail?.firstElementChild) return;
    const {direction: flow, columnGap} = getComputedStyle(rail);
    const step = rail.firstElementChild.getBoundingClientRect().width + (parseFloat(columnGap) || 0);
    rail.scrollBy({left: step * direction * (flow === "rtl" ? -1 : 1), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
  }
  return <div className={styles.railFrame} data-heading-controls={headerControls || undefined}>
    <div className={`${styles.rail} ${className}`} ref={ref} data-home-rail={stateKey}>{children}</div>
    {(headerControls || edges.previous) && <button type="button" className={`${styles.railArrow} ${styles.railBack}`} disabled={!edges.previous} onClick={() => move(-1)} aria-label={`Previous ${label}`}><ChevronLeft size={20} aria-hidden="true" /></button>}
    {(headerControls || edges.next) && <button type="button" className={`${styles.railArrow} ${styles.railNext}`} disabled={!edges.next} onClick={() => move(1)} aria-label={`Next ${label}`}><ChevronRight size={20} aria-hidden="true" /></button>}
  </div>;
}
