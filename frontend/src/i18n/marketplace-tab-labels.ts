import type {AppLocale} from './config';
const labels:Record<AppLocale,readonly string[]>={
 en:['Properties','Dealers','Builders','Workers','Professionals','Job seekers','Building materials','Home loans','Projects','Properties for sale','Properties for rent'],
 hi:['संपत्तियाँ','प्रॉपर्टी डीलर','बिल्डर','कामगार','पेशेवर','नौकरी चाहने वाले','निर्माण सामग्री','होम लोन','परियोजनाएँ','बिक्री के लिए संपत्तियाँ','किराये की संपत्तियाँ'],
 pa:['ਜਾਇਦਾਦਾਂ','ਪ੍ਰਾਪਰਟੀ ਡੀਲਰ','ਬਿਲਡਰ','ਕਾਮੇ','ਪੇਸ਼ੇਵਰ','ਨੌਕਰੀ ਲੱਭਣ ਵਾਲੇ','ਉਸਾਰੀ ਸਮੱਗਰੀ','ਘਰ ਕਰਜ਼ੇ','ਪ੍ਰੋਜੈਕਟ','ਵਿਕਰੀ ਲਈ ਜਾਇਦਾਦਾਂ','ਕਿਰਾਏ ਦੀਆਂ ਜਾਇਦਾਦਾਂ'],
 gu:['મિલકતો','પ્રોપર્ટી ડીલર','બિલ્ડર','કામદારો','વ્યાવસાયિકો','નોકરી શોધનારાઓ','બાંધકામ સામગ્રી','હોમ લોન','પ્રોજેક્ટ','વેચાણ માટે મિલકતો','ભાડે મિલકતો'],
 mr:['मालमत्ता','मालमत्ता दलाल','बिल्डर','कामगार','व्यावसायिक','नोकरी शोधणारे','बांधकाम साहित्य','गृहकर्ज','प्रकल्प','विक्रीसाठी मालमत्ता','भाड्याने मालमत्ता'],
 bn:['সম্পত্তি','প্রপার্টি ডিলার','নির্মাতা','কর্মী','পেশাজীবী','চাকরিপ্রার্থী','নির্মাণ সামগ্রী','গৃহঋণ','প্রকল্প','বিক্রয়ের জন্য সম্পত্তি','ভাড়ার সম্পত্তি'],
 ta:['சொத்துகள்','சொத்து முகவர்கள்','கட்டுநர்கள்','தொழிலாளர்கள்','நிபுணர்கள்','வேலை தேடுபவர்கள்','கட்டுமானப் பொருட்கள்','வீட்டுக் கடன்கள்','திட்டங்கள்','விற்பனைச் சொத்துகள்','வாடகைச் சொத்துகள்'],
 te:['ఆస్తులు','ప్రాపర్టీ డీలర్లు','బిల్డర్లు','కార్మికులు','నిపుణులు','ఉద్యోగార్థులు','నిర్మాణ సామగ్రి','గృహ రుణాలు','ప్రాజెక్టులు','అమ్మకానికి ఆస్తులు','అద్దె ఆస్తులు'],
 kn:['ಆಸ್ತಿಗಳು','ಆಸ್ತಿ ದಲ್ಲಾಳಿಗಳು','ಬಿಲ್ಡರ್‌ಗಳು','ಕಾರ್ಮಿಕರು','ವೃತ್ತಿಪರರು','ಉದ್ಯೋಗಾರ್ಥಿಗಳು','ನಿರ್ಮಾಣ ಸಾಮಗ್ರಿಗಳು','ಗೃಹ ಸಾಲಗಳು','ಯೋಜನೆಗಳು','ಮಾರಾಟದ ಆಸ್ತಿಗಳು','ಬಾಡಿಗೆ ಆಸ್ತಿಗಳು'],
 es:['Propiedades','Agentes','Constructores','Trabajadores','Profesionales','Candidatos','Materiales de construcción','Hipotecas','Proyectos','Propiedades en venta','Propiedades en alquiler'],
 fr:['Biens','Agents','Promoteurs','Artisans','Professionnels','Candidats','Matériaux de construction','Prêts immobiliers','Projets','Biens à vendre','Biens à louer'],
 de:['Immobilien','Makler','Bauträger','Handwerker','Fachleute','Bewerber','Baumaterialien','Immobilienkredite','Projekte','Immobilien kaufen','Immobilien mieten'],
 pt:['Imóveis','Corretores','Construtores','Trabalhadores','Profissionais','Candidatos','Materiais de construção','Crédito habitação','Projetos','Imóveis à venda','Imóveis para arrendar'],
 zh:['房产','房产经纪人','开发商','工人','专业人士','求职者','建筑材料','住房贷款','项目','出售房产','出租房产'],
 ja:['不動産','不動産業者','建設業者','作業員','専門家','求職者','建築資材','住宅ローン','プロジェクト','売買物件','賃貸物件'],
 ar:['العقارات','الوسطاء','المطورون','العمال','المهنيون','الباحثون عن عمل','مواد البناء','قروض الإسكان','المشروعات','عقارات للبيع','عقارات للإيجار'],
};
const findJobsLabels:Record<AppLocale,string>={en:"Find Jobs",hi:"नौकरियाँ खोजें",pa:"ਨੌਕਰੀਆਂ ਲੱਭੋ",gu:"નોકરીઓ શોધો",mr:"नोकऱ्या शोधा",bn:"চাকরি খুঁজুন",ta:"வேலைகளைத் தேடுங்கள்",te:"ఉద్యోగాలు వెతకండి",kn:"ಉದ್ಯೋಗಗಳನ್ನು ಹುಡುಕಿ",es:"Buscar empleo",fr:"Trouver un emploi",de:"Jobs finden",pt:"Encontrar emprego",zh:"查找工作",ja:"仕事を探す",ar:"ابحث عن وظائف"};
export const marketplaceTabLabels=(locale:AppLocale)=>labels[locale].map((label,index)=>index===5?findJobsLabels[locale]:label);
