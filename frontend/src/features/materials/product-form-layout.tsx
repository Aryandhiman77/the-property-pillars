"use client";

import type {ReactNode} from "react";
import {BadgeCheck, Image as PhotoIcon, Truck} from "lucide-react";
import styles from "./product-form-layout.module.css";

export function ProductFormLayout({title, description, catalogue, publication, field}: {
  title: ReactNode; description: ReactNode; catalogue: ReactNode; publication: ReactNode; field: (key: string) => ReactNode;
}) {
  return <div className={styles.layout}>
    <div className={styles.identity}>
      <div className={styles.title}>{title}<span className={styles.supplier}><BadgeCheck size={12} aria-hidden="true"/>Supplier product</span></div>
      <div>{description}</div>
    </div>
    {catalogue}
    <div className={styles.product}>
      <div className={styles.details}>
        {field("brand")}{field("variant")}
        <div className={styles.wide}>{field("summary")}</div>
        {field("minimumOrderQuantity")}{field("pricingType")}
        {field("indicativePrice")}{field("maxPrice")}
        {field("priceIncludesTax")}
        <div className={styles.wide}>{field("specification")}</div>
      </div>
      <aside className={styles.photos} aria-label="Product photos">
        <header><PhotoIcon size={24} aria-hidden="true"/><div><h2>Upload product photos</h2><p>Add clear photos of the product, packaging and specifications.</p></div></header>
        <div className={styles.photoControl}>{field("mediaUrls")}</div>
      </aside>
    </div>
    <section className={styles.delivery} aria-labelledby="material-delivery-heading">
      <header className={styles.sectionHeading}><Truck size={26} aria-hidden="true"/><div><h2 id="material-delivery-heading">Availability &amp; delivery details</h2><p>Share stock and delivery information to help buyers plan better.</p></div></header>
      <div className={styles.deliveryGrid}>{field("availabilityStatus")}<div className={styles.deliveryToggle}>{field("deliveryAvailable")}</div>{field("deliveryRadiusKm")}
        <div className={styles.contact}>{field("photoEnquiryPhone")}</div>
      </div>
    </section>
    <div className={styles.publication}>{publication}</div>
  </div>;
}
