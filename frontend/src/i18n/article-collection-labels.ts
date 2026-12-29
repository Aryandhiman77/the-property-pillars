import type {AppLocale} from "./config";

const keys = ["title", "BUYING_GUIDES", "SELLING_GUIDES", "RENTING_GUIDES", "CONSTRUCTION_GUIDES", "INTERIOR_DESIGN_GUIDES", "PROPERTY_MAINTENANCE", "MARKET_INSIGHTS"] as const;
const labels: Record<AppLocale, readonly string[]> = {
  en: ["Guide collections", "Buying Guides", "Selling Guides", "Renting Guides", "Construction Guides", "Interior Design Guides", "Property Maintenance", "Market Insights"],
  es: ["Colecciones de guías", "Guías de compra", "Guías de venta", "Guías de alquiler", "Guías de construcción", "Guías de diseño de interiores", "Mantenimiento de propiedades", "Análisis del mercado"],
  fr: ["Collections de guides", "Guides d’achat", "Guides de vente", "Guides de location", "Guides de construction", "Guides de décoration intérieure", "Entretien immobilier", "Analyses du marché"],
  de: ["Ratgebersammlungen", "Kaufratgeber", "Verkaufsratgeber", "Mietratgeber", "Bauratgeber", "Ratgeber zur Innenraumgestaltung", "Immobilienpflege", "Markteinblicke"],
  pt: ["Coleções de guias", "Guias de compra", "Guias de venda", "Guias de arrendamento", "Guias de construção", "Guias de design de interiores", "Manutenção de imóveis", "Análises do mercado"],
  zh: ["指南合集", "购房指南", "售房指南", "租房指南", "施工指南", "室内设计指南", "房产维护", "市场洞察"],
  ja: ["ガイド集", "購入ガイド", "売却ガイド", "賃貸ガイド", "建設ガイド", "インテリアデザインガイド", "不動産の維持管理", "市場動向"],
  hi: ["मार्गदर्शिका संग्रह", "खरीद मार्गदर्शिकाएँ", "बिक्री मार्गदर्शिकाएँ", "किराये की मार्गदर्शिकाएँ", "निर्माण मार्गदर्शिकाएँ", "इंटीरियर डिज़ाइन मार्गदर्शिकाएँ", "संपत्ति रखरखाव", "बाज़ार विश्लेषण"],
  pa: ["ਗਾਈਡ ਸੰਗ੍ਰਹਿ", "ਖਰੀਦ ਗਾਈਡਾਂ", "ਵਿਕਰੀ ਗਾਈਡਾਂ", "ਕਿਰਾਏ ਦੀਆਂ ਗਾਈਡਾਂ", "ਉਸਾਰੀ ਗਾਈਡਾਂ", "ਅੰਦਰੂਨੀ ਡਿਜ਼ਾਈਨ ਗਾਈਡਾਂ", "ਜਾਇਦਾਦ ਦੀ ਸਾਂਭ ਸੰਭਾਲ", "ਬਾਜ਼ਾਰ ਵਿਸ਼ਲੇਸ਼ਣ"],
  bn: ["নির্দেশিকা সংকলন", "কেনার নির্দেশিকা", "বিক্রির নির্দেশিকা", "ভাড়ার নির্দেশিকা", "নির্মাণ নির্দেশিকা", "অন্দরসজ্জার নির্দেশিকা", "সম্পত্তি রক্ষণাবেক্ষণ", "বাজার বিশ্লেষণ"],
  gu: ["માર્ગદર્શિકા સંગ્રહ", "ખરીદી માર્ગદર્શિકા", "વેચાણ માર્ગદર્શિકા", "ભાડાની માર્ગદર્શિકા", "બાંધકામ માર્ગદર્શિકા", "ઇન્ટિરિયર ડિઝાઇન માર્ગદર્શિકા", "મિલકત જાળવણી", "બજાર વિશ્લેષણ"],
  mr: ["मार्गदर्शिका संग्रह", "खरेदी मार्गदर्शिका", "विक्री मार्गदर्शिका", "भाडे मार्गदर्शिका", "बांधकाम मार्गदर्शिका", "अंतर्गत सजावट मार्गदर्शिका", "मालमत्ता देखभाल", "बाजार विश्लेषण"],
  ta: ["வழிகாட்டித் தொகுப்புகள்", "வாங்குதல் வழிகாட்டிகள்", "விற்பனை வழிகாட்டிகள்", "வாடகை வழிகாட்டிகள்", "கட்டுமான வழிகாட்டிகள்", "உட்புற வடிவமைப்பு வழிகாட்டிகள்", "சொத்து பராமரிப்பு", "சந்தை ஆய்வுகள்"],
  te: ["మార్గదర్శక సేకరణలు", "కొనుగోలు మార్గదర్శకాలు", "అమ్మకపు మార్గదర్శకాలు", "అద్దె మార్గదర్శకాలు", "నిర్మాణ మార్గదర్శకాలు", "ఇంటీరియర్ డిజైన్ మార్గదర్శకాలు", "ఆస్తి నిర్వహణ", "మార్కెట్ విశ్లేషణలు"],
  kn: ["ಮಾರ್ಗದರ್ಶಿ ಸಂಗ್ರಹಗಳು", "ಖರೀದಿ ಮಾರ್ಗದರ್ಶಿಗಳು", "ಮಾರಾಟ ಮಾರ್ಗದರ್ಶಿಗಳು", "ಬಾಡಿಗೆ ಮಾರ್ಗದರ್ಶಿಗಳು", "ನಿರ್ಮಾಣ ಮಾರ್ಗದರ್ಶಿಗಳು", "ಒಳಾಂಗಣ ವಿನ್ಯಾಸ ಮಾರ್ಗದರ್ಶಿಗಳು", "ಆಸ್ತಿ ನಿರ್ವಹಣೆ", "ಮಾರುಕಟ್ಟೆ ವಿಶ್ಲೇಷಣೆ"],
  ar: ["مجموعات الأدلة", "أدلة الشراء", "أدلة البيع", "أدلة الإيجار", "أدلة البناء", "أدلة التصميم الداخلي", "صيانة العقارات", "رؤى السوق"],
};
export function articleCollectionLabels(locale: AppLocale) {
  return Object.fromEntries(keys.map((key, index) => [key, labels[locale][index]])) as Record<typeof keys[number], string>;
}
