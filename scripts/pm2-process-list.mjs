/** PM2 can print daemon/client version warnings before its JSON payload. */
export function parsePm2ProcessList(output) {
  for(const match of output.matchAll(/^\s*\[/gm)){
    try{const result=JSON.parse(output.slice(match.index).trim());if(Array.isArray(result))return result;}catch{}
  }
  throw Error("PM2 did not return a process list");
}
