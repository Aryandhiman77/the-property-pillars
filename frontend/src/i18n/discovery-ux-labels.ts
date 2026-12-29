import type {AppLocale} from "./config";
const labels:Record<AppLocale,readonly string[]>={
 en:["View results","Results update as you select filters.","Loading locations…","No matching locations. Try another city or locality.","Locations could not be loaded."],
 hi:["परिणाम देखें","फ़िल्टर चुनते ही परिणाम अपडेट होते हैं।","स्थान लोड हो रहे हैं…","कोई स्थान नहीं मिला। दूसरा शहर या इलाका खोजें।","स्थान लोड नहीं हो सके।"],
 pa:["ਨਤੀਜੇ ਵੇਖੋ","ਫਿਲਟਰ ਚੁਣਨ ਨਾਲ ਨਤੀਜੇ ਅੱਪਡੇਟ ਹੁੰਦੇ ਹਨ।","ਟਿਕਾਣੇ ਲੋਡ ਹੋ ਰਹੇ ਹਨ…","ਕੋਈ ਟਿਕਾਣਾ ਨਹੀਂ ਮਿਲਿਆ। ਹੋਰ ਸ਼ਹਿਰ ਜਾਂ ਇਲਾਕਾ ਖੋਜੋ।","ਟਿਕਾਣੇ ਲੋਡ ਨਹੀਂ ਹੋ ਸਕੇ।"],
 gu:["પરિણામો જુઓ","ફિલ્ટર પસંદ કરતાં પરિણામો બદલાય છે.","સ્થાનો લોડ થઈ રહ્યાં છે…","કોઈ સ્થાન મળ્યું નથી. બીજું શહેર કે વિસ્તાર શોધો.","સ્થાનો લોડ થઈ શક્યાં નથી."],
 ta:["முடிவுகளைக் காண்க","வடிகட்டிகளைத் தேர்ந்தெடுக்கும்போது முடிவுகள் புதுப்பிக்கப்படும்.","இடங்கள் ஏற்றப்படுகின்றன…","பொருத்தமான இடங்கள் இல்லை. வேறு நகரம் அல்லது பகுதியைத் தேடவும்.","இடங்களை ஏற்ற முடியவில்லை."],
 te:["ఫలితాలు చూడండి","ఫిల్టర్లను ఎంచుకుంటే ఫలితాలు నవీకరించబడతాయి.","ప్రాంతాలు లోడ్ అవుతున్నాయి…","సరిపోలే ప్రాంతాలు లేవు. మరో నగరం లేదా ప్రాంతాన్ని వెతకండి.","ప్రాంతాలను లోడ్ చేయలేకపోయాము."],
 kn:["ಫಲಿತಾಂಶಗಳನ್ನು ನೋಡಿ","ಫಿಲ್ಟರ್ ಆಯ್ಕೆ ಮಾಡಿದಾಗ ಫಲಿತಾಂಶಗಳು ನವೀಕರಿಸುತ್ತವೆ.","ಸ್ಥಳಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ…","ಹೊಂದುವ ಸ್ಥಳಗಳಿಲ್ಲ. ಬೇರೆ ನಗರ ಅಥವಾ ಪ್ರದೇಶವನ್ನು ಹುಡುಕಿ.","ಸ್ಥಳಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."],
 mr:["निकाल पाहा","फिल्टर निवडताच निकाल अद्ययावत होतात.","स्थाने लोड होत आहेत…","जुळणारे स्थान नाही. दुसरे शहर किंवा परिसर शोधा.","स्थाने लोड करता आली नाहीत."],
 bn:["ফলাফল দেখুন","ফিল্টার বেছে নিলে ফলাফল আপডেট হয়।","স্থান লোড হচ্ছে…","মিলছে এমন স্থান নেই। অন্য শহর বা এলাকা খুঁজুন।","স্থান লোড করা যায়নি।"],
 es:["Ver resultados","Los resultados se actualizan al elegir filtros.","Cargando ubicaciones…","No hay ubicaciones coincidentes. Prueba otra ciudad o zona.","No se pudieron cargar las ubicaciones."],
 fr:["Voir les résultats","Les résultats changent lorsque vous choisissez des filtres.","Chargement des lieux…","Aucun lieu correspondant. Essayez une autre ville ou un autre quartier.","Impossible de charger les lieux."],
 de:["Ergebnisse anzeigen","Die Ergebnisse werden bei der Filterauswahl aktualisiert.","Orte werden geladen…","Keine passenden Orte. Suchen Sie eine andere Stadt oder Gegend.","Orte konnten nicht geladen werden."],
 pt:["Ver resultados","Os resultados são atualizados ao selecionar filtros.","Carregando locais…","Nenhum local correspondente. Tente outra cidade ou região.","Não foi possível carregar os locais."],
 zh:["查看结果","选择筛选条件后，结果会自动更新。","正在加载地点…","没有匹配的地点。请尝试其他城市或地区。","无法加载地点。"],
 ja:["結果を見る","フィルターを選ぶと結果が更新されます。","場所を読み込み中…","一致する場所がありません。別の都市や地域を検索してください。","場所を読み込めませんでした。"],
 ar:["عرض النتائج","تُحدَّث النتائج عند اختيار المرشحات.","جارٍ تحميل المواقع…","لا توجد مواقع مطابقة. جرّب مدينة أو منطقة أخرى.","تعذر تحميل المواقع."],
};
export function discoveryUxLabels(locale:string){const values=labels[locale as AppLocale]??labels.en;return {viewResults:values[0]!,automatic:values[1]!,loadingLocations:values[2]!,noLocations:values[3]!,locationsError:values[4]!};}
