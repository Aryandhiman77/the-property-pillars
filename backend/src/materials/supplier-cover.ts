import {isUploadedVideoUrl} from "@the-property-pillar/contracts";
/** Only pass files already selected as public and images from published products. */
export function supplierCover(publicFileId:string|undefined,media:unknown){
 const photo=Array.isArray(media)?media.find((value):value is string=>typeof value==="string"&&/^(?:https?:\/\/|\/api\/v1\/uploads\/|\/images\/)/i.test(value)&&!isUploadedVideoUrl(value)&&/\.(?:webp|png|jpe?g|avif|gif)(?:[?#]|$)/i.test(value)):undefined;
 return {cover:publicFileId?"/api/v1/profiles/files/"+encodeURIComponent(publicFileId):photo??null,coverFallback:photo??null};
}
