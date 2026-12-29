const labels:Record<string,readonly string[]>={
 en:["City","Delivery city","Select City","Change","In This City","Nearby Areas","All Cities","25 km · measured from city centres","Clear location"],
 hi:["शहर","डिलीवरी शहर","शहर चुनें","बदलें","इस शहर में","आसपास के क्षेत्र","सभी शहर","25 किमी · शहर के केंद्र से दूरी","स्थान हटाएँ"],
 pa:["ਸ਼ਹਿਰ","ਡਿਲਿਵਰੀ ਸ਼ਹਿਰ","ਸ਼ਹਿਰ ਚੁਣੋ","ਬਦਲੋ","ਇਸ ਸ਼ਹਿਰ ਵਿੱਚ","ਨੇੜਲੇ ਖੇਤਰ","ਸਾਰੇ ਸ਼ਹਿਰ","25 ਕਿ.ਮੀ. · ਸ਼ਹਿਰ ਦੇ ਕੇਂਦਰ ਤੋਂ ਦੂਰੀ","ਟਿਕਾਣਾ ਹਟਾਓ"],
 gu:["શહેર","ડિલિવરી શહેર","શહેર પસંદ કરો","બદલો","આ શહેરમાં","નજીકના વિસ્તારો","બધાં શહેરો","25 કિમી · શહેરના કેન્દ્રથી અંતર","સ્થાન દૂર કરો"],
 ta:["நகரம்","விநியோக நகரம்","நகரத்தைத் தேர்வுசெய்","மாற்று","இந்த நகரில்","அருகிலுள்ள பகுதிகள்","அனைத்து நகரங்கள்","25 கி.மீ. · நகர மையத்திலிருந்து தூரம்","இருப்பிடத்தை நீக்கு"],
 mr:["शहर","वितरणाचे शहर","शहर निवडा","बदला","या शहरात","जवळचे भाग","सर्व शहरे","25 किमी · शहराच्या केंद्रापासून अंतर","स्थान काढा"],
 te:["నగరం","డెలివరీ నగరం","నగరాన్ని ఎంచుకోండి","మార్చు","ఈ నగరంలో","సమీప ప్రాంతాలు","అన్ని నగరాలు","25 కి.మీ. · నగర కేంద్రం నుండి దూరం","స్థానాన్ని తొలగించు"],
 kn:["ನಗರ","ವಿತರಣಾ ನಗರ","ನಗರ ಆಯ್ಕೆಮಾಡಿ","ಬದಲಿಸಿ","ಈ ನಗರದಲ್ಲಿ","ಹತ್ತಿರದ ಪ್ರದೇಶಗಳು","ಎಲ್ಲಾ ನಗರಗಳು","25 ಕಿ.ಮೀ. · ನಗರ ಕೇಂದ್ರದಿಂದ ದೂರ","ಸ್ಥಳ ತೆಗೆದುಹಾಕಿ"],
 bn:["শহর","ডেলিভারির শহর","শহর বাছুন","পরিবর্তন","এই শহরে","কাছাকাছি এলাকা","সব শহর","২৫ কিমি · শহরের কেন্দ্র থেকে দূরত্ব","অবস্থান মুছুন"],
 ar:["المدينة","مدينة التوصيل","اختر مدينة","تغيير","في هذه المدينة","المناطق القريبة","كل المدن","25 كم · المسافة من مراكز المدن","مسح الموقع"],
 es:["Ciudad","Ciudad de entrega","Seleccionar ciudad","Cambiar","En esta ciudad","Zonas cercanas","Todas las ciudades","25 km · desde los centros urbanos","Borrar ubicación"],
 fr:["Ville","Ville de livraison","Choisir une ville","Modifier","Dans cette ville","À proximité","Toutes les villes","25 km · depuis les centres-villes","Effacer le lieu"],
 de:["Stadt","Lieferstadt","Stadt auswählen","Ändern","In dieser Stadt","Umgebung","Alle Städte","25 km · ab Stadtzentrum","Ort löschen"],
 pt:["Cidade","Cidade de entrega","Selecionar cidade","Alterar","Nesta cidade","Áreas próximas","Todas as cidades","25 km · dos centros urbanos","Limpar localização"],
 zh:["城市","配送城市","选择城市","更改","本市","附近地区","所有城市","25 公里 · 从市中心测量","清除位置"],
 ja:["都市","配送先の都市","都市を選択","変更","この都市内","周辺地域","すべての都市","25 km · 都市中心部からの距離","場所をクリア"],
};
export function cityDiscoveryLabels(locale:string){
 const [city,delivery,select,change,inCity,nearby,all,note,clear]=labels[locale]||labels.en;
 return {city,delivery,select,change,inCity,nearby,all,note,clear};
}
