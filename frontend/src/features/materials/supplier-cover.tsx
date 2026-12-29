"use client";
import Image from "next/image";
import {useState} from "react";
import {imageSource} from "@/lib/image-source";
/** Decorative cover: uploaded cover, published product photo, then a materials image. */
export function SupplierCover({cover,fallback,sizes="(max-width:700px) 92vw,360px"}:{cover?:string|null;fallback?:string|null;sizes?:string}){
 const [failed,setFailed]=useState<string[]>([]);
 const sources=[...new Set([imageSource(cover),imageSource(fallback),"/images/daylight/banners/materials.webp"].filter(Boolean))];
 const source=sources.find(src=>!failed.includes(src));
 return source?<Image src={source} alt="" fill sizes={sizes} unoptimized onError={()=>setFailed(old=>old.includes(source)?old:[...old,source])}/>:null;
}
