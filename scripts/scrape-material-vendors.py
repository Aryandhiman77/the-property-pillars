"""Capture public Google Maps suppliers with per-field provenance. No account writes.

Uses the public search-data link actually supplied by Google's Maps HTML.
Raw responses are retained in ignored seed-data for audit and reproducible imports.
"""
import concurrent.futures,datetime,gzip,hashlib,html,json,re,time,urllib.parse,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'seed-data'/'material-vendors-2026-12-08'
RAW=OUT/'google';RAW.mkdir(parents=True,exist_ok=True)
NOW=datetime.datetime.now(datetime.timezone.utc).isoformat()
UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
CITIES=[('Ambala','Haryana','IN'),('Chandigarh','Chandigarh','IN'),('Panchkula','Haryana','IN'),('Kaithal','Haryana','IN'),('Karnal','Haryana','IN'),('Sonipat','Haryana','IN'),('Delhi','Delhi','IN'),('Noida','Uttar Pradesh','IN'),('Bengaluru','Karnataka','IN'),('Mumbai','Maharashtra','IN'),('Pune','Maharashtra','IN'),('Patna','Bihar','IN'),('Navi Mumbai','Maharashtra','IN'),('Kasba Bihar','Bihar','IN'),('Sonpur Bihar','Bihar','IN'),('Vaishali Bihar','Bihar','IN'),('New York City','New York','US'),('Hyderabad','Telangana','IN'),('Chennai','Tamil Nadu','IN'),('Kolkata','West Bengal','IN'),('Ahmedabad','Gujarat','IN'),('Jaipur','Rajasthan','IN'),('Gurugram','Haryana','IN')]
TERMS=['cement dealers','tile dealers','paint dealers','plywood suppliers','steel suppliers','plumbing material suppliers','UltraTech Cement dealers','JK Cement dealers','Asian Paints dealers','Kajaria tiles dealers','Berger Paints dealers','Astral pipes dealers']
def get(url):
 for attempt in range(2):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':UA,'Accept-Language':'en-US,en;q=0.8'}),timeout=35) as r:return r.read(5_000_000).decode('utf8','replace')
  except Exception:
   if attempt:raise
   time.sleep(1)
def at(v,*indexes):
 try:
  for i in indexes:v=v[i]
  return v
 except (TypeError,IndexError,KeyError):return None
def strings(v):
 if isinstance(v,str):yield v
 elif isinstance(v,list):
  for c in v:yield from strings(c)
def extract(data):
 found={}
 def walk(v):
  if not isinstance(v,list):return
  if len(v)>78 and isinstance(v[11],str) and isinstance(v[13],list) and isinstance(v[78],str) and v[78].startswith('ChIJ'):
   name=v[11];place=v[78];address=v[39] or v[18] or '';country=at(v,243)
   site=at(v,7,0)
   if site and site.startswith('/url?'):site=urllib.parse.parse_qs(urllib.parse.urlsplit(site).query).get('q',[None])[0]
   phones=[]
   for s in strings(at(v,178)):
    if s.startswith('tel:'):phones.append(s[4:])
   photos=[s for s in strings(at(v,37)) if s.startswith('https://lh') and 'googleusercontent.com/' in s]
   # Owner description, unlike reviews/user contributions, is first-party evidence.
   description=at(v,32,1,1) or at(v,32,0,1)
   if not isinstance(description,str):description=None
   found[place]={'placeId':place,'name':name,'categories':v[13],'address':address,'locality':v[14] if isinstance(v[14],str) else None,'countryCode':country,'website':site if isinstance(site,str) and site.startswith('http') else None,'phones':list(dict.fromkeys(phones)),'coordinates':[at(v,9,2),at(v,9,3)],'ownerDescription':description,'photos':list(dict.fromkeys(photos))[:3],'sourceUrl':'https://www.google.com/maps/search/?api=1&query='+urllib.parse.quote(name)+'&query_place_id='+place,'capturedAt':NOW}
   return
  for c in v:walk(c)
 walk(data);return list(found.values())
def query(job):
 city,state,country,term=job;q=f'{term} {city}';key=hashlib.sha256(q.encode()).hexdigest()[:20];path=RAW/(key+'.json.gz')
 if path.exists():return json.loads(gzip.decompress(path.read_bytes()))
 try:
  page=get('https://www.google.com/maps/search/'+urllib.parse.quote(q)+'?hl=en&gl='+country.lower())
  match=re.search(r'<link href="([^"]+tbm=map[^"]+)"',page)
  if not match:raise ValueError('Google did not return its public search-data link')
  url='https://www.google.com'+html.unescape(match[1]);raw=get(url);data=json.loads(raw.removeprefix(")]}'\n"))
  rows=extract(data);result={'query':q,'city':city,'state':state,'countryCode':country,'url':url,'capturedAt':NOW,'items':rows}
  path.write_bytes(gzip.compress(json.dumps(result,ensure_ascii=False).encode()))
  (RAW/(key+'.raw.json.gz')).write_bytes(gzip.compress(raw.encode()))
  print(json.dumps({'query':q,'vendors':len(rows)}),flush=True);return result
 except Exception as e:
  print(json.dumps({'query':q,'error':str(e)}),flush=True);return {'query':q,'city':city,'state':state,'countryCode':country,'items':[],'error':str(e)}
if __name__=='__main__':
 jobs=[(*city,term) for city in CITIES for term in TERMS]
 extra={
  'Ambala':['Nerolac paint dealers','Vectus water tank dealers'],
  'Chandigarh':['Nerolac paint dealers','Vectus water tank dealers','Simpolo tile dealers','Hindware sanitaryware dealers'],
  'Panchkula':['Nerolac paint dealers','Vectus water tank dealers','Simpolo tile dealers','Cera sanitaryware dealers','Greenply plywood dealers'],
  'Kaithal':['Birla Opus paint gallery','Nerolac paint dealers','Vectus water tank dealers','Simpolo tile dealers','Hindware sanitaryware dealers','Greenply plywood dealers','Jindal Panther steel dealers'],
  'Sonipat':['Nerolac paint dealers','Vectus water tank dealers','Greenply plywood dealers'],
  'Navi Mumbai':['Nerolac paint dealers','Vectus water tank dealers','Simpolo tile dealers','Cera sanitaryware dealers','Greenply plywood dealers'],
  'Kasba Bihar':['Birla Opus paint dealers','Nerolac paint dealers','Vectus water tank dealers','Greenply plywood dealers'],
  'Sonpur Bihar':['Birla Opus paint dealers','Nerolac paint dealers','Vectus water tank dealers','Greenply plywood dealers'],
  'Vaishali Bihar':['Birla Opus paint dealers','Nerolac paint dealers','Vectus water tank dealers','Greenply plywood dealers'],
  'New York City':['Benjamin Moore paint stores','Sherwin-Williams paint stores','Kohler bathroom showrooms','Daltile tile dealers','PPG paint stores','Benjamin Moore paint stores Manhattan'],
 }
 for target in CITIES:
  for term in extra.get(target[0],[]):jobs.append((*target,term))
 for target in CITIES:
  if target[0] in ['Panchkula','Kaithal','Karnal','Sonipat']:
   for term in ['Havells electrical dealers','Polycab wire dealers','Jaquar sanitaryware dealers','Cera sanitaryware dealers','CenturyPly plywood dealers','Nerolac paint dealers']:
    jobs.append((*target,term))
 audit=ROOT/'tmp'/'vendor-source-audit.log'
 if audit.exists():
  records=[json.loads(line) for line in audit.read_text(encoding='utf8').splitlines() if line.startswith('{')]
  places=next((r['propertyPlaces'] for r in records if 'propertyPlaces' in r),[])
  for place in places:
   name=place['city'];city='Bengaluru' if re.search('bangalore|bengaluru',name,re.I) else 'Pune' if name.startswith('Pune') else 'Delhi' if 'Delhi' in name else 'Mumbai' if name=='Western Mumbai' else name
   target=next((c for c in CITIES if c[0]==city),None)
   if target:
    for locality in place['localities']:jobs.append((*target,'cement dealers '+locality))
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(query,jobs))
 by_id={}
 for result in results:
  for p in result['items']:
   p['discoveryCity']=result['city'];p['discoveryState']=result['state'];p['discoveryCountry']=result['countryCode'];p['query']=result['query']
   by_id.setdefault(result['city']+'|'+p['placeId'],p)
 (OUT/'discovery.json').write_text(json.dumps({'capturedAt':NOW,'targets':[{'city':c,'state':s,'country':co,'target':20} for c,s,co in CITIES],'queries':[{k:v for k,v in r.items() if k!='items'} for r in results],'vendors':list(by_id.values())},ensure_ascii=False,indent=2),encoding='utf8')
 print(json.dumps({'uniqueVendors':len(by_id),'failedQueries':sum('error'in r for r in results),'source':'GOOGLE_MAPS','file':str(OUT/'discovery.json')}),flush=True)
