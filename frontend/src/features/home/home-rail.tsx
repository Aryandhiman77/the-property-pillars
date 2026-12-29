"use client";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import {RailControls} from "@/components/ui/rail-controls";
import {
  listingNavigationEvent,
  railPosition,
  saveRailPosition,
} from "@/lib/listing-navigation";
import styles from "./home-sections.module.css";
export function HomeRail({
  children,
  className = "",
  label,
  stateKey = label,
  alwaysShowControls = false,
}: {
  children: ReactNode;
  className?: string;
  label: string;
  stateKey?: string;
  headerControls?: boolean;
  alwaysShowControls?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const rail = ref.current;
    if (!rail) return;
    const path = window.location.pathname + window.location.search;
    const restore = () => {
      if (path === window.location.pathname + window.location.search)
        rail.scrollLeft = railPosition(stateKey);
    };
    const save = () => {
      if (path === window.location.pathname + window.location.search)
        saveRailPosition(stateKey, rail.scrollLeft);
    };
    restore();
    rail.addEventListener("scroll", save, { passive: true });
    window.addEventListener("popstate", restore);
    window.addEventListener(listingNavigationEvent, restore);
    document.addEventListener("click", save, true);
    return () => {
      rail.removeEventListener("scroll", save);
      window.removeEventListener("popstate", restore);
      window.removeEventListener(listingNavigationEvent, restore);
      document.removeEventListener("click", save, true);
    };
  }, [children, stateKey]);
  return (
    <div className={styles.railFrame} data-slider-frame>
      <div
        id={id}
        className={`${styles.rail} ${className}`}
        ref={ref}
        tabIndex={0}
        role="region"
        aria-label={label}
        data-home-rail={stateKey}
      >
        {children}
      </div>
      <RailControls track={ref} controlsId={id} label={label} alwaysVisible={alwaysShowControls}/>
    </div>
  );
}
