import {safeHttpUrl, imageSource} from "@/lib/image-source";
import {PropertyGallery} from "./property-gallery";
import css from "./advertiser-profile.module.css";

export type BusinessOffice = {address?:string|null; registered?:boolean; mapUrl?:string; embed?:string; coordinates?:number[]; images?: {url:string; source?:string}[]};
export function OfficeLocation({office,name,worker=false}:{office?:BusinessOffice;name:string;worker?:boolean}) {
  const coords = office?.coordinates;
  const pin = coords?.length === 2 && coords.every(Number.isFinite) ? coords.join(",") : "";
  const officeQuery = pin || office?.address || office?.mapUrl;
  const mapLink = safeHttpUrl(office?.mapUrl) || (officeQuery ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(officeQuery) : "");
  const embed = office?.embed && /^https:\/\/(?:www\.|maps\.)?google\.com\/maps(?:\/embed\?|\?)/.test(office.embed) ? office.embed :
    officeQuery ? "https://maps.google.com/maps?output=embed&z=17&q=" + encodeURIComponent(officeQuery) : "";
  if (!office?.address && !mapLink && !embed && !office?.images?.length) return null;
  return <section className={css.panel}>
            <h2>{worker?"Work location":office?.registered ? "Registered office" : "Office location"}</h2>
            {office?.address && <address>{mapLink ? <a href={mapLink} target="_blank" rel="noopener noreferrer">{office.address}</a> : office.address}</address>}
            <div className={css.officeLayout} data-worker={worker||undefined}>
              {!worker&&<div className={css.officePhotos}>
                {office?.images?.some(image => imageSource(image.url)) ? <PropertyGallery title={name + " registered office"}
                  sources={office.images.map(image => imageSource(image.url)).filter(Boolean)} /> : <p>Office photos are not available yet.</p>}
              </div>}
              {embed && <iframe className={css.officeMap} loading="lazy" title={name + (worker?" work location map":" office map")} src={embed} referrerPolicy="strict-origin-when-cross-origin"/>}
            </div>
            {!office?.address && mapLink && <a href={mapLink} target="_blank" rel="noopener noreferrer">{worker?'Open location in Google Maps':'Open office in Google Maps'}</a>}
          </section>;
}
