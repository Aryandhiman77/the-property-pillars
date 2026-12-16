/** Catalogue choices, not a claim that a particular vendor stocks these brands.
 * Product ranges checked against manufacturer sites on 2026-12-05. Keep the
 * existing four brand names stable so previously saved references still work.
 */
export const supplyBrands = [
  "UltraTech", "ACC", "Ambuja Cement", "Tata Steel", "Tata Tiscon", "JSW Neosteel",
  "Asian Paints", "Berger Paints", "Kajaria", "Somany", "Astral", "Supreme",
  "Hindware", "Jaquar", "CERA", "Havells", "Finolex Cables", "Greenply",
  "CenturyPly", "Saint-Gobain", "Dr. Fixit", "Fevicol", "Roff", "Other",
] as const;

export const supplyCategories = [
  "Ready-mix concrete", "Sand", "Aggregate", "Marble", "Granite", "Doors/Windows",
  "Hardware", "Roofing", "Waterproofing", "Adhesives", "Plywood / Boards", "Glass",
  "Fabrication Materials", "Gypsum / Drywall", "Insulation", "Construction chemicals",
  "Tools & Fasteners",
] as const;

export const supplyCatalogSources = [
  "https://www.ultratechcement.com/products/ultratech-cement.php",
  "https://www.acchelp.in/all-products",
  "https://www.adani.com/businesses/materials/cement",
  "https://tatatiscon.co.in/",
  "https://www.jswneosteel.in/",
  "https://www.asianpaints.com/products.html",
  "https://www.bergerpaints.com/sitemap",
  "https://www.kajariaceramics.com/tiles",
  "https://www.somanyceramics.com/",
  "https://www.astralpipes.com/plumbing-pipes-fittings/",
  "https://www.supreme.co.in/",
  "https://www.somanyimpresa.com/hindware-limited.html",
  "https://www.jaquar.com/en/",
  "https://www.cera-india.com/",
  "https://www.havells.com/content/dam/havells/brouchers/dealer/price-list/Havells_ConsumerCables.pdf",
  "https://www.finolex.com/",
  "https://www.greenply.com/products",
  "https://www.centuryply.com/",
  "https://www.insulation-india.saint-gobain.com/about-us.html",
  "https://www.pidilite.com/?page_id=221",
] as const;
