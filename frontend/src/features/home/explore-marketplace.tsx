"use client";
import Image from "next/image";
import {ArrowUpRight} from "lucide-react";
import {useTranslations} from "next-intl";
import {localePrefix} from "@the-property-pillar/contracts";
import {DiscoveryLink} from "@/features/location/discovery-link";
import {marketplaceArtwork} from "@/config/marketplace";
import {marketplaceTabLabels} from "@/i18n/marketplace-tab-labels";
import type {AppLocale} from "@/i18n/config";
import styles from "./explore-marketplace.module.css";

const headings:Record<AppLocale,readonly [string,string]>={
 en:["Explore our marketplace","Everything you need to buy, build and manage property."],
 hi:["हमारा मार्केटप्लेस देखें","प्रॉपर्टी खरीदने, बनाने और संभालने की हर ज़रूरत एक जगह।"],
 pa:["ਸਾਡਾ ਮਾਰਕੀਟਪਲੇਸ ਵੇਖੋ","ਪ੍ਰਾਪਰਟੀ ਖਰੀਦਣ, ਬਣਾਉਣ ਅਤੇ ਸੰਭਾਲਣ ਲਈ ਸਭ ਕੁਝ।"],
 gu:["અમારું માર્કેટપ્લેસ જુઓ","મિલકત ખરીદવા, બનાવવા અને સંભાળવા માટે બધું એક જ જગ્યાએ."],
 mr:["आमचे मार्केटप्लेस पाहा","मालमत्ता खरेदी, बांधकाम आणि व्यवस्थापनासाठी सर्व काही."],
 ta:["எங்கள் சந்தையை ஆராயுங்கள்","சொத்து வாங்க, கட்ட மற்றும் நிர்வகிக்க தேவையான அனைத்தும்."],
 te:["మా మార్కెట్‌ప్లేస్‌ను అన్వేషించండి","ఆస్తి కొనుగోలు, నిర్మాణం, నిర్వహణకు కావలసినవన్నీ."],
 kn:["ನಮ್ಮ ಮಾರುಕಟ್ಟೆಯನ್ನು ಅನ್ವೇಷಿಸಿ","ಆಸ್ತಿ ಖರೀದಿ, ನಿರ್ಮಾಣ ಮತ್ತು ನಿರ್ವಹಣೆಗೆ ಬೇಕಾದ ಎಲ್ಲವೂ."],
 bn:["আমাদের মার্কেটপ্লেস দেখুন","সম্পত্তি কেনা, নির্মাণ ও পরিচালনার সব প্রয়োজন এক জায়গায়।"],
 es:["Explora nuestro mercado","Todo para comprar, construir y gestionar propiedades."],
 fr:["Explorez notre marketplace","Tout pour acheter, construire et gérer votre bien."],
 de:["Unseren Marktplatz entdecken","Alles zum Kaufen, Bauen und Verwalten von Immobilien."],
 pt:["Explore o nosso mercado","Tudo para comprar, construir e gerir imóveis."],
 zh:["探索我们的房产市场","购买、建造和管理房产所需的一切。"],
 ja:["マーケットプレイスを探す","不動産の購入・建築・管理に必要なすべてを。"],
 ar:["استكشف سوقنا العقاري","كل ما تحتاجه لشراء العقارات وبنائها وإدارتها."],
};
export function ExploreMarketplace({locale}:{locale:string}){
 const t=useTranslations("Site"),tabs=marketplaceTabLabels(locale as AppLocale);
 const [heading,description]=headings[locale as AppLocale]??headings.en;
 const cards=[
  {route:"properties?intent=SALE",title:t("homesForSale"),description:locale==="en"?"Find homes, land and commercial spaces to buy.":t("propertyDescription"),image:marketplaceArtwork.banner("properties"),position:"70% center"},
  {route:"properties?intent=RENT",title:t("homesForRent"),description:locale==="en"?"Discover homes and commercial rentals.":t("propertyDescription"),image:marketplaceArtwork.interior,position:"35% center"},
  {route:"dealers",title:t("dealers"),description:locale==="en"?"Connect with local real estate dealers.":t("dealersDescription"),image:marketplaceArtwork.banner("dealers"),position:"70% center"},
  {route:"professionals",title:t("professionals"),description:locale==="en"?"Find architects, designers and consultants.":t("professionalsDescription"),image:marketplaceArtwork.banner("professionals"),position:"75% center"},
  {route:"workers",title:t("workers"),description:locale==="en"?"Hire tradespeople for repair and construction.":t("workersDescription"),image:marketplaceArtwork.banner("workers"),position:"75% center"},
  {route:"materials",title:tabs[6],description:locale==="en"?"Browse construction supplies and vendors.":t("materialsDescription"),image:marketplaceArtwork.banner("materials"),position:"65% center"},
  {route:"finance-services",title:tabs[7],description:locale==="en"?"Explore financing options for your property.":t("loanDescription"),image:marketplaceArtwork.banner("finance-services"),position:"70% center"},
  {route:"projects",title:t("projects"),description:locale==="en"?"Discover new and ongoing developments.":t("projectsDescription"),image:marketplaceArtwork.banner("projects"),position:"70% center"},
 ];
 return <section className={`market-width ${styles.section}`} aria-labelledby="marketplace-explore-title" data-marketplace-explore data-reveal-on-scroll>
  <div className={styles.hero}>
   <Image fill src="/images/marketplace-explore-banner.png" alt="" sizes="(max-width:700px) 100vw,1400px" className={styles.banner}/>
   <div className={styles.heading}><h2 id="marketplace-explore-title">{heading}</h2><p>{description}</p></div>
  </div>
  <div className={styles.grid}>
   {cards.map(card=><DiscoveryLink key={card.route} href={`${localePrefix(locale)}/${card.route}`} className={styles.card}>
    <span className={styles.photo}><Image fill src={card.image} alt="" sizes="(max-width:700px) 22vw,100px" style={{objectPosition:card.position}}/></span>
    <span className={styles.copy}><h3>{card.title}</h3><span>{card.description}</span></span>
    <ArrowUpRight size={16} aria-hidden="true" className={styles.arrow}/>
   </DiscoveryLink>)}
  </div>
 </section>;
}
