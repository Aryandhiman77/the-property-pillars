import type {AppLocale} from "./config";
const keys = ["more", "builders", "lease", "construction", "interior", "legal", "maintenance", "management", "support", "sellMaterials"] as const;
const labels: Record<AppLocale, readonly string[]> = {
 en:["More","Builders","Properties for lease","Construction services","Interior design","Legal and documentation","Home maintenance","Property management","Help and support","Sell building materials"],
 hi:["और देखें","बिल्डर","लीज़ पर संपत्तियाँ","निर्माण सेवाएँ","इंटीरियर डिज़ाइन","कानूनी और दस्तावेज़ सेवाएँ","घर का रखरखाव","संपत्ति प्रबंधन","सहायता और समर्थन","निर्माण सामग्री बेचें"],
 pa:["ਹੋਰ","ਬਿਲਡਰ","ਲੀਜ਼ ਲਈ ਜਾਇਦਾਦਾਂ","ਉਸਾਰੀ ਸੇਵਾਵਾਂ","ਅੰਦਰੂਨੀ ਡਿਜ਼ਾਈਨ","ਕਾਨੂੰਨੀ ਅਤੇ ਦਸਤਾਵੇਜ਼ੀ ਸੇਵਾਵਾਂ","ਘਰ ਦੀ ਸਾਂਭ ਸੰਭਾਲ","ਜਾਇਦਾਦ ਪ੍ਰਬੰਧਨ","ਮਦਦ ਅਤੇ ਸਹਾਇਤਾ","ਉਸਾਰੀ ਸਮੱਗਰੀ ਵੇਚੋ"],
 bn:["আরও","নির্মাতা","লিজের সম্পত্তি","নির্মাণ পরিষেবা","অন্দরসজ্জা","আইনি ও নথিপত্র পরিষেবা","বাড়ির রক্ষণাবেক্ষণ","সম্পত্তি ব্যবস্থাপনা","সাহায্য ও সহায়তা","নির্মাণ সামগ্রী বিক্রি করুন"],
 gu:["વધુ","બિલ્ડરો","લીઝ માટેની મિલકતો","બાંધકામ સેવાઓ","ઇન્ટિરિયર ડિઝાઇન","કાનૂની અને દસ્તાવેજી સેવાઓ","ઘરની જાળવણી","મિલકત વ્યવસ્થાપન","મદદ અને સહાય","બાંધકામ સામગ્રી વેચો"],
 mr:["आणखी","बिल्डर","लीजवरील मालमत्ता","बांधकाम सेवा","अंतर्गत सजावट","कायदेशीर आणि दस्तऐवजीकरण","घराची देखभाल","मालमत्ता व्यवस्थापन","मदत आणि सहाय्य","बांधकाम साहित्य विका"],
 ta:["மேலும்","கட்டுமான நிறுவனங்கள்","குத்தகைக்கான சொத்துகள்","கட்டுமானச் சேவைகள்","உட்புற வடிவமைப்பு","சட்ட மற்றும் ஆவணச் சேவைகள்","வீட்டுப் பராமரிப்பு","சொத்து மேலாண்மை","உதவி மற்றும் ஆதரவு","கட்டுமானப் பொருட்களை விற்கவும்"],
 te:["మరిన్ని","బిల్డర్లు","లీజు ఆస్తులు","నిర్మాణ సేవలు","ఇంటీరియర్ డిజైన్","చట్టపరమైన మరియు పత్ర సేవలు","ఇంటి నిర్వహణ","ఆస్తి నిర్వహణ","సహాయం మరియు మద్దతు","నిర్మాణ సామగ్రిని అమ్మండి"],
 kn:["ಇನ್ನಷ್ಟು","ಬಿಲ್ಡರ್‌ಗಳು","ಲೀಸ್ ಆಸ್ತಿಗಳು","ನಿರ್ಮಾಣ ಸೇವೆಗಳು","ಒಳಾಂಗಣ ವಿನ್ಯಾಸ","ಕಾನೂನು ಮತ್ತು ದಾಖಲೆ ಸೇವೆಗಳು","ಮನೆ ನಿರ್ವಹಣೆ","ಆಸ್ತಿ ನಿರ್ವಹಣೆ","ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ","ನಿರ್ಮಾಣ ಸಾಮಗ್ರಿಗಳನ್ನು ಮಾರಾಟ ಮಾಡಿ"],
 es:["Más","Constructores","Propiedades en arrendamiento","Servicios de construcción","Diseño de interiores","Servicios legales y documentación","Mantenimiento del hogar","Gestión de propiedades","Ayuda y soporte","Vender materiales de construcción"],
 fr:["Plus","Promoteurs","Biens en bail","Services de construction","Décoration intérieure","Droit et documentation","Entretien du logement","Gestion immobilière","Aide et assistance","Vendre des matériaux de construction"],
 de:["Mehr","Bauträger","Immobilien zur Pacht","Bauleistungen","Innenraumgestaltung","Recht und Dokumentation","Hausinstandhaltung","Immobilienverwaltung","Hilfe und Support","Baumaterialien verkaufen"],
 pt:["Mais","Construtores","Imóveis para locação","Serviços de construção","Design de interiores","Direito e documentação","Manutenção da casa","Gestão de imóveis","Ajuda e suporte","Vender materiais de construção"],
 zh:["更多","开发商","长期租赁房产","建筑服务","室内设计","法律与文件服务","家居维护","物业管理","帮助与支持","销售建筑材料"],
 ja:["その他","建設業者","リース物件","建設サービス","インテリアデザイン","法律・書類サービス","住宅の維持管理","不動産管理","ヘルプとサポート","建材を販売"],
 ar:["المزيد","المطورون","عقارات للتأجير بعقد طويل","خدمات البناء","التصميم الداخلي","الخدمات القانونية والوثائق","صيانة المنازل","إدارة العقارات","المساعدة والدعم","بيع مواد البناء"],
};
export function marketplaceNavigationLabels(locale: AppLocale) {
 return Object.fromEntries(keys.map((key,index)=>[key,labels[locale][index]])) as Record<typeof keys[number],string>;
}
