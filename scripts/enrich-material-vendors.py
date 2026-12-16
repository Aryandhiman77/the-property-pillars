"""Verify actual product offerings on suppliers' public sites; do not infer inventory.

Input is scraped Google business data. Only owner descriptions, explicit products
in an official business title, JSON-LD Products, or vendor catalogue headings are
accepted as offering evidence. Directory category membership alone is insufficient.
"""
import concurrent.futures,gzip,hashlib,html,importlib.util,json,re,sys,urllib.parse,urllib.request,uuid
from html.parser import HTMLParser
from pathlib import Path
spec=importlib.util.spec_from_file_location('vendor_scraper',Path(__file__).with_name('scrape-material-vendors.py'))
scraper=importlib.util.module_from_spec(spec);spec.loader.exec_module(scraper)
OUT,NOW,UA,CITIES=scraper.OUT,scraper.NOW,scraper.UA,scraper.CITIES
EVIDENCE=OUT/'websites';EVIDENCE.mkdir(parents=True,exist_ok=True)
BRANDS=['Birla Opus','Birla White','UltraTech','JK Cement','JK Super','Ambuja','ACC','Bangur','Shree Cement','Birla','Asian Paints','Berger','Nerolac','Dulux','Indigo','Nippon','Kajaria','Somany','Johnson','Orientbell','Simpolo','AGL','RAK','Nitco','Cera','Hindware','Jaquar','Astral','Ashirvad','Finolex','Supreme','Prince','Vectus','Sintex','Tata','Jindal','SAIL','JSW','Kamdhenu','CenturyPly','Century','Greenply','Greenlam','Merino','Havells','Polycab','RR Kabel','Anchor','Legrand','Ambuja Cement','USG','Quikrete','Sakrete','Sherwin-Williams','Benjamin Moore','Behr','PPG','Daltile','Mohawk','Shaw','James Hardie','Kohler','American Standard','Delta','Moen','CertainTeed','Owens Corning','GAF','Sika','Mapei','Laticrete','Armstrong','Trex','AZEK']
MATERIALS=[('CEMENT',r'\bcement\b'),('TMT_STEEL',r'\bTMT\b|\bsteel bars?\b|\bsaria\b'),('TILES',r'\btiles?\b'),('PAINTS',r'\bpaints?\b|\bprimer\b|\bputty\b'),('PLUMBING',r'\bpipes?\b|\bplumbing\b|\bwater (?:storage )?tanks?\b'),('SANITARYWARE',r'\bsanitary\b|\bsanitaryware\b|\bbasin\b|\bfaucet\b|\bshower\b|\btoilet\b'),('ELECTRICALS',r'\belectrical\b|\bwires?\b|\bcables?\b|\bswitch(?:es)?\b|\bLED\b'),('PLYWOOD_BOARDS',r'\bplywood\b|\blaminates?\b|\bMDF\b'),('BRICKS_BLOCKS',r'\bbricks?\b|\bAAC blocks?\b'),('STEEL_METALS',r'\bstainless steel\b|\bsteel sheets?\b')]
LOCATORS={'jkcement.com':('JK Cement','CEMENT'),'ultratechcement.com':('UltraTech','CEMENT'),'stores.mycemco.com':('mycem','CEMENT'),'stores.bangurcement.com':('Bangur','CEMENT'),'asianpaints.com':('Asian Paints','PAINTS'),'bergerpaints.com':('Berger','PAINTS'),'nerolac.com':('Nerolac','PAINTS'),'dulux.in':('Dulux','PAINTS'),'stores.kajariaceramics.com':('Kajaria','TILES'),'somanyceramics.com':('Somany','TILES'),'orientbell.com':('Orientbell','TILES'),'channelpartner.vectus.in':('Vectus','PLUMBING'),'dealer.indigotints.com':('Indigo','PAINTS'),'greenply.com':('Greenply','PLYWOOD_BOARDS'),'centuryply.com':('CenturyPly','PLYWOOD_BOARDS'),'jindalpanther.com':('Jindal','TMT_STEEL'),'tatatiscon.co.in':('Tata','TMT_STEEL')}
def clean(s):return re.sub(r'\s+',' ',html.unescape(s or '')).strip()
def brand(s):return next((b for b in BRANDS if re.search(r'(?<![a-z])'+re.escape(b)+r'(?![a-z])',s,re.I)),None)
def category(s):return next((code for code,pat in MATERIALS if re.search(pat,s,re.I)),None)
class Document(HTMLParser):
 def __init__(self,url):super().__init__(convert_charrefs=True);self.url=url;self.links=[];self.images=[];self.headings=[];self.jsonld=[];self.parts=[];self.title='';self.stack=[];self.heading=None;self.anchor=None;self.script=None
 def handle_starttag(self,tag,attrs):
  a=dict(attrs);self.stack.append(tag)
  if tag in ['h1','h2','h3','h4','title']:self.heading=[tag,[]]
  if tag=='a':self.anchor=[urllib.parse.urljoin(self.url,a.get('href','')),[]]
  if tag=='img':
   src=a.get('data-src') or a.get('data-lazy-src') or a.get('data-original') or a.get('src','')
   if not src or src.startswith('data:'):
    candidates=(a.get('data-srcset') or a.get('srcset') or '').split(',')
    src=candidates[-1].strip().split(' ')[0] if candidates[-1].strip() else ''
   if src and not src.startswith('data:'):self.images.append({'url':urllib.parse.urljoin(self.url,src),'alt':a.get('alt') or ''})
  if tag=='script' and 'ld+json' in a.get('type',''):self.script=[]
 def handle_endtag(self,tag):
  if self.heading and self.heading[0]==tag:
   text=clean(' '.join(self.heading[1]));self.headings.append(text)
   if tag=='title':self.title=text
   self.heading=None
  if tag=='a' and self.anchor:self.links.append({'url':self.anchor[0],'text':clean(' '.join(self.anchor[1]))});self.anchor=None
  if tag=='script' and self.script is not None:
   try:self.jsonld.append(json.loads(''.join(self.script)))
   except Exception:pass
   self.script=None
  if tag in self.stack:self.stack=self.stack[:len(self.stack)-1-self.stack[::-1].index(tag)]
 def handle_data(self,data):
  if self.script is not None:self.script.append(data)
  if not any(t in self.stack for t in ['script','style','noscript']):
   self.parts.append(data)
   if self.heading:self.heading[1].append(data)
   if self.anchor:self.anchor[1].append(data)
 def result(self):return {'url':self.url,'title':self.title,'headings':self.headings,'text':clean(' '.join(self.parts))[:90000],'links':self.links,'images':self.images,'structured':self.jsonld}
def fetch(url):
 key=hashlib.sha256(url.encode()).hexdigest()[:24];file=EVIDENCE/(key+'.json.gz')
 if file.with_suffix('.failed').exists():return None
 if file.exists():
  try:return json.loads(gzip.decompress(file.read_bytes()))
  except (ValueError,OSError,EOFError):pass
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':UA}),timeout=15) as response:
   if 'text/html' not in response.headers.get('Content-Type',''):return None
   content=response.read(2_000_000).decode('utf8','replace');parser=Document(response.url);parser.feed(content);page=parser.result()
   temporary=file.with_suffix('.'+uuid.uuid4().hex+'.tmp');temporary.write_bytes(gzip.compress(json.dumps(page,ensure_ascii=False).encode()));temporary.replace(file);return page
 except Exception:
  file.with_suffix('.failed').touch();return None
def nodes(v):
 if isinstance(v,dict):
  yield v
  for value in v.values():yield from nodes(value)
 elif isinstance(v,list):
  for value in v:yield from nodes(value)
def is_region(p):
 country=p.get('countryCode') or p['discoveryCountry'];city=p['discoveryCity'];address=p['address'].lower()
 if country!=p['discoveryCountry']:return False
 if country=='IN' and p['discoveryState'].lower() not in address:return False
 aliases={'Bengaluru':['bengaluru','bangalore'],'Delhi':['delhi'],'New York City':['new york','ny '],'Gurugram':['gurugram','gurgaon'],'Sonipat':['sonipat','sonepat'],'Sonpur Bihar':['sonpur','sonepur'],'Kasba Bihar':['kasba'],'Vaishali Bihar':['vaishali']}
 return any(alias in address for alias in aliases.get(city,[city.lower()]))
def enrich(p):
 if not is_region(p) or not p.get('phones'):return None
 if re.search(r'painting service|painting contractor|paint applicator',p['name'],re.I):return None
 if not any(re.search(r'suppli|store|dealer|wholesale|manufacturer|distributor|lumber|hardware',cat,re.I) for cat in p['categories']):return None
 pages=[];website=p.get('website');host=urllib.parse.urlsplit(website or '').hostname or ''
 if website and not re.search(r'(^|\.)(facebook.com|instagram.com|youtube.com|justdial.com|indiamart.com)$',host):
  page=fetch(website)
  if page:
   pages.append(page)
   internal=[l for l in page['links'] if urllib.parse.urlsplit(l['url']).hostname==urllib.parse.urlsplit(page['url']).hostname]
   candidates=[]
   for kind in ['contact','product','about']:
    link=next((l['url'] for l in internal if kind in (l['url']+' '+l['text']).lower() and l['url']!=page['url']),None)
    if link and link not in candidates:candidates.append(link)
   for link in candidates[:2]:
    child=fetch(link)
    if child:pages.append(child)
 offerings=[]
 def add(title,cat,b,source,kind,description=None,data=None):
  title=clean(title)
  if not title or len(title)>150 or not cat or not b:return
  if kind in ['STRUCTURED_PRODUCT','VENDOR_CATALOGUE_HEADING'] and (len(title)>95 or len(title.split())>12 or re.search(r'[?|]|\b(?:dealer|supplier|distributor|gallery|shop|store|contact|dream|trusted|building|since|information|service|policy|disclaimer|sitemap|blog|terms|visit|join|benefits|learn|architect|welcome|company|faqs|offers|trading|zone|solutions|ltd|pvt|capacity|installed|charts|growth|efficiency|inaugurates|tops|GW|India|news)\b',title,re.I) or title.casefold()==p['name'].casefold()):return
  if any(o['title'].casefold()==title.casefold() for o in offerings):return
  data=dict(data or {})
  if not data.get('mediaUrls'):
   # Many supplier catalogues have ordinary/lazy-loaded product images without
   # JSON-LD. Match their alt text to the product name, never the shop logo.
   normalize=lambda s:re.sub(r'[^a-z0-9]+',' ',s.casefold()).strip()
   name=normalize(title)
   photos=[i['url'] for page in pages if page['url']==source for i in page['images']
    if normalize(i.get('alt') or '')==name and i['url'].startswith(('https://','http://'))
    and not re.search(r'logo|icon|banner|placeholder|\.svg(?:\?|$)',i['url']+' '+(i.get('alt') or ''),re.I)]
   if photos:data['mediaUrls']=list(dict.fromkeys(photos))[:4]
  offerings.append({'title':title,'category':cat,'brand':b,'description':description,'data':data,'evidence':{'url':source,'kind':kind,'text':title}})
 for page in pages:
  for node in nodes(page['structured']):
   types=node.get('@type') or [];types=[types] if isinstance(types,str) else types
   if 'Product' not in types:continue
   title=clean(node.get('name') if isinstance(node.get('name'),str) else '');b=node.get('brand');b=b.get('name') if isinstance(b,dict) else b;b=b if isinstance(b,str) else brand(title);cat=category(title)
   data={};offer=node.get('offers')
   if isinstance(offer,dict) and offer.get('price') is not None and offer.get('priceCurrency') in ['INR','USD']:
    try:
     price=float(offer['price'])
     if 0<price<1e15:data.update(pricingType='FIXED',indicativePrice=price,currency=offer['priceCurrency'])
    except (ValueError,TypeError):pass
   imgs=node.get('image') or [];imgs=[imgs] if isinstance(imgs,(str,dict)) else imgs
   data['mediaUrls']=[urllib.parse.urljoin(page['url'],v if isinstance(v,str) else v.get('url','')) for v in imgs if isinstance(v,(str,dict))][:4]
   add(title,cat,b,page['url'],'STRUCTURED_PRODUCT',clean(node.get('description'))[:500] if isinstance(node.get('description'),str) else None,data)
  for heading in page['headings']:
   if 4<len(heading)<110 and not re.search('dealer|supplier|best|shop|manufacturer|contact|find|near|why |welcome|services|review|blog|benefit|about|choose|buy |price|faq|distributor|solution',heading,re.I):
    b=brand(heading);cat=category(heading)
    if b and cat:add(heading,cat,b,page['url'],'VENDOR_CATALOGUE_HEADING')
  locator=next((v for key,v in LOCATORS.items() if host==key or host.endswith('.'+key)),None)
  if locator and brand(page['text']) and (re.search('dealer|authorised|authorized|store|supplier',page['text'],re.I)):
   b,cat=locator
   # The locator must name this particular shop, not just show a national search page.
   shop=re.sub(r'(?:ultratech|jk cement|asian paints|berger|nerolac|kajaria|vectus|authori[sz]ed|dealer|partner|\||-).*','',p['name'],flags=re.I).strip()
   if len(shop)>3 and shop.casefold() in page['text'].casefold() or p['placeId'] in page['text']:
    noun={'CEMENT':'cement','PAINTS':'paints','TILES':'tiles','PLUMBING':'water tanks','PLYWOOD_BOARDS':'plywood','TMT_STEEL':'TMT steel bars'}[cat]
    add(b if b.lower().endswith(noun) else b+' '+noun,cat,b,page['url'],'OFFICIAL_BRAND_DEALER_OFFERING')
 # Explicit brand + material in a business's own Google title is evidence of an offering.
 b=brand(p['name']);cat=category(p['name']) or (category(' '.join(p['categories'])) if b else None)
 if b and cat:
  noun={'CEMENT':'cement','PAINTS':'paints','TILES':'tiles','PLUMBING':'pipes and plumbing supplies','SANITARYWARE':'sanitaryware','ELECTRICALS':'electrical supplies','PLYWOOD_BOARDS':'plywood','TMT_STEEL':'TMT steel bars','BRICKS_BLOCKS':'bricks and blocks','STEEL_METALS':'steel products'}[cat]
  add(b if b.lower().endswith(noun) else b+' '+noun,cat,b,p['sourceUrl'],'GOOGLE_BUSINESS_EXPLICIT_PRODUCT')
  offerings[-1]['evidence']['text']=p['name']+'; '+', '.join(p['categories'])
 if not offerings:return None
 emails=[];whatsapp=None;logo=None
 for page in pages:
  for l in page['links']:
   u=l['url']
   if u.startswith('mailto:'):
    value=u[7:].split('?')[0].lower()
    if re.fullmatch(r'[\w.+-]+@[\w.-]+\.[a-z]{2,}',value) and not re.search('noreply|careers|example|youremail|yourname',value):emails.append({'value':value,'source':page['url']})
   parsed=urllib.parse.urlsplit(u)
   if parsed.hostname in ['wa.me','api.whatsapp.com','web.whatsapp.com']:
    value=parsed.path.strip('/') if parsed.hostname=='wa.me' else urllib.parse.parse_qs(parsed.query).get('phone',[''])[0];digits=re.sub(r'\D','',value)
    if 10<=len(digits)<=15:whatsapp={'value':'+'+digits,'source':page['url']}
  logo=logo or next((i['url'] for i in page['images'] if 'logo' in ((i['alt'] or '')+' '+i['url']).lower() and urllib.parse.urlsplit(i['url']).hostname==urllib.parse.urlsplit(page['url']).hostname and not i['url'].endswith('.svg')),None)
 delivery=next(({'value':True,'source':page['url']} for page in pages if p['name'].casefold() in page['text'].casefold() and re.search(r'\b(?:we deliver|delivery available|same.day delivery|free delivery)\b',page['text'],re.I)),None)
 p={**p,'email':emails[0] if emails else None,'whatsapp':whatsapp,'logo':logo,'delivery':delivery,'offerings':offerings[:8],'websiteSources':[page['url'] for page in pages]}
 return p
def safe_enrich(p):
 try:return enrich(p)
 except Exception as e:
  print(json.dumps({'placeId':p['placeId'],'error':str(e)}),flush=True);return None
if __name__=='__main__':
 discovery=json.loads((OUT/'discovery.json').read_text(encoding='utf8'));vendors=discovery['vendors'];results=[]
 if '--new-only' in sys.argv:
  prior=json.loads((OUT/'discovery-before-last-gap.json').read_text(encoding='utf8'))
  evaluated={(p['discoveryCity'],p['placeId']) for p in prior['vendors']}
  results=json.loads((OUT/'verified-offerings.json').read_text(encoding='utf8'))['candidates']
  vendors=[p for p in vendors if (p['discoveryCity'],p['placeId']) not in evaluated]
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
  for i,p in enumerate(pool.map(safe_enrich,vendors)):
   if p:results.append(p)
   if i%30==0:print(json.dumps({'processed':i+1,'total':len(vendors),'eligible':len(results)}),flush=True)
 selected=[];counts={};seen_contacts=set()
 for city,state,country in CITIES:
  matches=[p for p in results if p['discoveryCity']==city]
  # Prefer richer catalogue evidence and independently collected business contacts.
  matches.sort(key=lambda p:(-sum(o['evidence']['kind']=='STRUCTURED_PRODUCT' for o in p['offerings']),-len(p['websiteSources']),-len(p['offerings'])))
  for p in matches:
   phone=re.sub(r'\D','',p['phones'][0]);key=p['email']['value'] if p['email'] else phone
   if key in seen_contacts:continue
   seen_contacts.add(key);selected.append(p);counts[city]=counts.get(city,0)+1
   if counts[city]>=20:break
 report={'capturedAt':NOW,'targets':discovery['targets'],'counts':counts,'eligibleTotal':len(results),'selected':selected,'shortfalls':[{'city':c,'target':20,'found':counts.get(c,0)} for c,s,co in CITIES if counts.get(c,0)<20]}
 report['candidates']=results
 (OUT/'verified-offerings.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
 print(json.dumps({k:v for k,v in report.items() if k not in ['selected','candidates']}),flush=True)
