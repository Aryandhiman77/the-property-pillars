"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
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
}: {
  children: ReactNode;
  className?: string;
  label: string;
  stateKey?: string;
  headerControls?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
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
    <div className={styles.railFrame}>
      <div
        className={`${styles.rail} ${className}`}
        ref={ref}
        tabIndex={0}
        role="region"
        aria-label={label}
        data-home-rail={stateKey}
      >
        {children}
      </div>
    </div>
  );
}
