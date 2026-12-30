"use client";

import {useLayoutEffect,type ReactNode} from "react";
import {listingNavigationEvent} from "@/lib/listing-navigation";
import {updateListingSearch,useListingSearch} from "@/features/marketplace/use-listing-search";
import {ListingViewToggle} from "@/features/marketplace/listing-view-toggle";
import design from "@/features/marketplace/listing-results.module.css";
import directory from "@/features/marketplace/directory.module.css";
import styles from "./projects.module.css";

export function ProjectResultsView({total, children}: {total: number; children: ReactNode}) {
  const search=useListingSearch(),grid=search.get('view')!=='list';
  const setGrid=(value:boolean)=>updateListingSearch({view:value?'grid':'list'});
  useLayoutEffect(()=>{if(!new URLSearchParams(window.location.search).has('view')&&matchMedia('(max-width:900px)').matches)updateListingSearch({view:'list'});},[]);
  useLayoutEffect(()=>{window.dispatchEvent(new Event(listingNavigationEvent));},[]);
  if (total === 0) return <>{children}</>;
  return <>
    <div className={design.toolbar}><strong role="status">{total} matching projects</strong>
      <div><ListingViewToggle grid={grid} onChange={setGrid} /></div>
    </div>
    <div data-grid={grid || undefined} className={`${directory.resultsList} ${styles.projectResults} ${grid ? design.propGrid : styles.projectList}`}>{children}</div>
  </>;
}
