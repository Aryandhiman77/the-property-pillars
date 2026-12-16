/** Cache sourced catalogue images locally and repair only imported material media.
 * node --import tsx backend/scripts/repair-material-product-images.mjs [--apply]
 * Requires an evidence manifest in tmp/material-photo-plan.json. Existing manual
 * uploads and concurrent edits are preserved. A before/after report stays private.
 */
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {prisma as db} from '../src/database/prisma.ts';
import {uploadDirectory} from '../src/uploads/images.ts';

const root=new URL('../../',import.meta.url);
const folder=new URL('seed-data/material-vendors-2026-12-08/photos/',root);
const plan=JSON.parse(await readFile(new URL('tmp/material-photo-plan.json',root),'utf8'));
const baseline=JSON.parse(await readFile(new URL('tmp/material-image-audit.json',root),'utf8'));
const hash=value=>createHash('sha256').update(value).digest('hex');
const apply=process.argv.includes('--apply');
const images=new Map(plan.flatMap(row=>row.photos.map(photo=>[photo.url,photo])));
const results=new Map();
await mkdir(folder,{recursive:true});
async function cache(photo){
 const destination=new URL(hash(photo.url)+'.webp',folder);
 try{
  let image;
  try{image=await readFile(destination);await sharp(image).metadata();}
  catch{
   const url=new URL(photo.url);
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password||/^(localhost|127\.|10\.|192\.168\.|\[)/i.test(url.hostname))throw Error('Not a public image URL');
   const response=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{'User-Agent':'Mozilla/5.0','Referer':photo.page??url.origin}});
   if(!response.ok)throw Error(`HTTP ${response.status}`);
   if(!/^image\//i.test(response.headers.get('content-type')??''))throw Error('Not an image response');
   if(Number(response.headers.get('content-length'))>12*1024*1024)throw Error('Image too large');
   const reader=response.body.getReader();let size=0;const chunks=[];
   for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>12*1024*1024){await reader.cancel();throw Error('Image too large');}chunks.push(value);}
   const decoder=sharp(Buffer.concat(chunks),{limitInputPixels:40_000_000,failOn:'error'});
   const meta=await decoder.metadata();
   if(!['jpeg','png','webp','avif','heif'].includes(meta.format)||meta.width<80||meta.height<80)throw Error('Not a usable product photo');
   image=await decoder.rotate().resize({width:1000,height:1000,fit:'inside',withoutEnlargement:true}).webp({quality:84}).toBuffer();
   await writeFile(destination,image);
  }
  return {...photo,cachedFile:destination.pathname.split('/').pop(),bytes:image.length,ok:true};
 }catch(error){return {...photo,ok:false,error:error.message};}
}
try{
 const queue=[...images.values()];let done=0;
 await Promise.all(Array.from({length:6},async()=>{for(;;){const photo=queue.shift();if(!photo)break;results.set(photo.url,await cache(photo));done++;if(done%25===0)console.log(JSON.stringify({downloaded:done,total:images.size}));}}));
 const report={capturedAt:new Date().toISOString(),apply,assets:[...results.values()],updated:[],skipped:[],missing:[]};
 for(const entry of plan){
  // A shared asset can be an exact match for one listing and a representative
  // catalogue photo for another. Keep matching evidence scoped to each listing.
  const candidates=entry.photos.map(photo=>({...results.get(photo.url),...photo})).filter(photo=>photo.ok);
  const exact=candidates.filter(photo=>photo.kind==='EXACT_PRODUCT');
  const photos=exact.length?exact:candidates.slice(0,1);
  if(!photos.length){report.missing.push({id:entry.id,title:entry.title});continue;}
  if(!apply)continue;
  const row=await db.workspaceItem.findUnique({where:{id:entry.id}});
  if(!row||!row.id.startsWith('sourced-material-product-')){report.skipped.push(entry.id);continue;}
  const before=baseline.find(item=>item.id===entry.id);
  if(JSON.stringify(row.data.mediaUrls??[])!==JSON.stringify(before?.data.mediaUrls??[])){report.skipped.push(entry.id);continue;}
  const urls=[],sources=[];
  for(const photo of photos){
   const image=await readFile(new URL(photo.cachedFile,folder));
   // Namespace identical catalogue photos by owner, preserving upload ownership.
   const name=hash(Buffer.concat([Buffer.from(row.tenantId+'\0'+row.ownerId+'\0'),image]))+'.webp';
   const path=uploadDirectory+'/'+name,url='/api/v1/uploads/'+name;
   try{await stat(path);}catch{await writeFile(path,image,{flag:'wx'});}
   const owner={tenantId:row.tenantId,userId:row.ownerId,purpose:'materialProducts:mediaUrls'};
   try{await stat(path+'.json');}catch{await writeFile(path+'.json',JSON.stringify(owner),{flag:'wx'});}
   if(urls.includes(url))continue;
   urls.push(url);sources.push({url,sourceUrl:photo.url,pageUrl:photo.page,alt:photo.alt||row.title,kind:photo.kind,capturedAt:report.capturedAt});
  }
  const previous=row.data.mediaUrls??[];
  const changed=await db.$transaction(async tx=>{
   // Guard the data snapshot so an upload made during the download is not lost.
   const update=await tx.workspaceItem.updateMany({where:{id:row.id,data:{equals:row.data}},data:{data:{...row.data,mediaUrls:urls,imageSources:sources}}});
   if(!update.count)return false;
   if(await tx.materialProduct.findUnique({where:{id:row.id},select:{id:true}})){
    await tx.materialProductMedia.deleteMany({where:{productId:row.id,kind:'IMAGE'}});
    for(const [position,url] of urls.entries())await tx.materialProductMedia.upsert({where:{productId_url:{productId:row.id,url}},create:{productId:row.id,url,kind:'IMAGE',position,altText:sources[position].alt,caption:sources[position].kind==='REPRESENTATIVE_BRAND_CATALOGUE'?'Representative brand catalogue photo':null},update:{position,altText:sources[position].alt}});
   }
   return true;
  });
  if(changed)report.updated.push({id:row.id,title:row.title,previous,mediaUrls:urls,imageSources:sources});else report.skipped.push(row.id);
 }
 await writeFile(new URL(apply?'../photo-repair-applied.json':'../photo-download-report.json',folder),JSON.stringify(report,null,2));
 console.log(JSON.stringify({apply,assets:images.size,downloaded:[...results.values()].filter(p=>p.ok).length,failed:[...results.values()].filter(p=>!p.ok).length,planned:plan.length,updated:report.updated.length,missing:report.missing.length,skipped:report.skipped.length}));
}finally{await db.$disconnect();}
