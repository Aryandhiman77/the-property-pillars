"use client";

import {useTranslations} from "next-intl";
import type {DirectoryKey} from "@/config/marketplace";
import {ContentCardSkeletons,type CardSkeletonKind,type SkeletonLayout} from "@/components/ui/content-skeleton";
import {useListingSearch} from "./use-listing-search";

export function ListingGridSkeleton({kind, count = 6, row,layout}: {kind: DirectoryKey; count?: number; row?: boolean;layout?:SkeletonLayout}) {
  const t = useTranslations("Site");
  const query=useListingSearch();
  const kinds:Record<DirectoryKey,CardSkeletonKind>={properties:"property",dealers:"dealer",materials:"material",professionals:"professional",workers:"worker",jobs:"job",projects:"project"};
  return <ContentCardSkeletons kind={kinds[kind]} count={count} label={t("loadingListings")} layout={layout||(row===undefined?(query.get("view")==="list"?"list":query.get("view")==="grid"?"grid":"auto"):row?"list":"grid")}/>;
}
