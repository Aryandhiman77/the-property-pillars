"use client";
import Link from "next/link";
import type {ReactNode} from "react";
import {useDiscoveryLocation as useSiteLocation} from "./use-discovery-location";
import {scopedLocationHref} from "./discovery-location";
export function DiscoveryLink({href,children,...props}:{href:string;children:ReactNode;className?:string;"data-pillar"?:string;"data-reveal-on-scroll"?:boolean}) {
  const {place}=useSiteLocation();
  return <Link href={scopedLocationHref(href,place)} {...props}>{children}</Link>;
}
