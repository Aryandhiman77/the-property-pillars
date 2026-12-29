"use client";

import {useLayoutEffect, useState, type RefObject} from "react";
import {ChevronLeft, ChevronRight} from "lucide-react";
import styles from "./rail-controls.module.css";

export function RailControls({track, controlsId, label, alwaysVisible = false}: {track: RefObject<HTMLElement | null>; controlsId: string; label: string; alwaysVisible?: boolean}) {
  const [bounds, setBounds] = useState({overflow: false, previous: false, next: false, rtl: false, left: 0, right: 0});
  useLayoutEffect(() => {
    const rail = track.current, frame = rail?.parentElement;
    if (!rail || !frame) return;
    let scheduled = 0;
    const update = () => {
      scheduled = 0;
      const maximum = Math.max(0, rail.scrollWidth - rail.clientWidth);
      const position = Math.min(maximum, Math.abs(rail.scrollLeft));
      const railStyle = getComputedStyle(rail);
      const startPadding = parseFloat(railStyle.paddingInlineStart) || 0, endPadding = parseFloat(railStyle.paddingInlineEnd) || 0;
      const pageOffset = window.scrollX;
      let leftEdge = 4, rightEdge = document.documentElement.clientWidth - 4;
      // Keep controls outside cards where space permits, inside any clipping panel.
      for (let parent = frame.parentElement; parent; parent = parent.parentElement) {
        if (["hidden", "clip", "auto", "scroll"].includes(getComputedStyle(parent).overflowX)) {
          const box = parent.getBoundingClientRect();
          leftEdge = Math.max(leftEdge, box.left + pageOffset + 4);
          rightEdge = Math.min(rightEdge, box.right + pageOffset - 4);
        }
      }
      const box = frame.getBoundingClientRect();
      const next = {overflow: maximum > startPadding + endPadding + 1, previous: position > startPadding + 1, next: position < maximum - endPadding - 1,
        rtl: railStyle.direction === "rtl", left: Math.max(-40, leftEdge - box.left - pageOffset), right: Math.max(-40, box.right + pageOffset - rightEdge)};
      setBounds(current => Object.keys(next).every(key => current[key as keyof typeof current] === next[key as keyof typeof next]) ? current : next);
    };
    const schedule = () => {if (!scheduled) scheduled = requestAnimationFrame(update);};
    const resize = new ResizeObserver(schedule);
    resize.observe(rail);resize.observe(frame);
    const observeItems = () => {Array.from(rail.children).forEach(item => resize.observe(item));schedule();};
    const mutation = new MutationObserver(observeItems);
    mutation.observe(rail, {childList: true});
    Array.from(rail.children).forEach(item => resize.observe(item));update();
    rail.addEventListener("scroll", schedule, {passive: true});
    window.addEventListener("scroll", schedule, {passive: true, capture: true});
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(scheduled);resize.disconnect();mutation.disconnect();
      rail.removeEventListener("scroll", schedule);window.removeEventListener("scroll", schedule, true);window.removeEventListener("resize", schedule);
    };
  }, [track]);

  function move(direction: number) {
    const rail = track.current;
    if (!rail) return;
    const rtl = getComputedStyle(rail).direction === "rtl";
    rail.scrollBy({left: direction * (rtl ? -1 : 1) * rail.clientWidth * .85,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  }
  if (!bounds.overflow && !alwaysVisible) return null;
  const Previous = bounds.rtl ? ChevronRight : ChevronLeft, Next = bounds.rtl ? ChevronLeft : ChevronRight;
  return <>
    <button type="button" className={styles.arrow} data-rail-arrow="previous" aria-label={`Previous ${label}`} aria-controls={controlsId}
      disabled={!bounds.previous} style={bounds.rtl ? {right: bounds.right} : {left: bounds.left}} onClick={() => move(-1)}><Previous size={24} aria-hidden="true"/></button>
    <button type="button" className={styles.arrow} data-rail-arrow="next" aria-label={`Next ${label}`} aria-controls={controlsId}
      disabled={!bounds.next} style={bounds.rtl ? {left: bounds.left} : {right: bounds.right}} onClick={() => move(1)}><Next size={24} aria-hidden="true"/></button>
  </>;
}
