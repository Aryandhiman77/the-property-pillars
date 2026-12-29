/** Exhaust an existing cursor API, retaining first-seen IDs and rejecting looping cursors. */
export async function collectCursorPages<T extends {id:string}>(load:(cursor:string|null)=>Promise<{items:T[];next:string|null}>):Promise<T[]> {
  const rows=new Map<string,T>(),visited=new Set<string>();let cursor:string|null=null;
  do{
    const page=await load(cursor);
    for(const row of page.items)if(!rows.has(row.id))rows.set(row.id,row);
    cursor=page.next;
    if(cursor){if(visited.has(cursor))throw new Error("The category catalogue changed. Refresh and try again.");visited.add(cursor);}
  }while(cursor);
  return [...rows.values()];
}
