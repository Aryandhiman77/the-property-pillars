"use client";

import {useEffect, useId, useRef, useState, type ReactNode} from "react";
import Link from "next/link";
import {SlidersHorizontal, X} from "lucide-react";
import styles from "./filter-container.module.css";

export function FilterContainer({count = 0, reset, resetHref, children, className = "", title = "Filters"}: {
  count?: number; reset?: () => void; resetHref?: string; children: ReactNode; className?: string; title?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null), panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [mobile, setMobile] = useState(false), [opened, setOpened] = useState(false);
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
  const content = <div ref={panel} className={`${className} ${styles.panel}`} data-filter-container>
    <header className={styles.heading}><strong><SlidersHorizontal size={15} aria-hidden="true"/>{title}{count > 0 && <small>({count})</small>}</strong>
      {resetHref ? <Link href={resetHref}>Clear all</Link> : <button type="button" onClick={reset}>Clear all</button>}
      {mobile && <button type="button" aria-label="Close filters" onClick={() => dialog.current?.close()}><X size={18}/></button>}
    </header>
    <div className={styles.content} data-filter-content tabIndex={0} aria-label={`${title} options`}>{children}</div>
  </div>;
  return mobile ? <><button type="button" className={styles.trigger} aria-controls={id} onClick={() => {setOpened(true); dialog.current?.showModal();}}><SlidersHorizontal size={16}/>{title}{count > 0 ? ` (${count})` : ""}</button>
    <dialog ref={dialog} id={id} className={styles.drawer} aria-label="Listing filters" onClick={event => {if (event.target === dialog.current) dialog.current.close();}}>{opened && content}</dialog></> : content;
}
