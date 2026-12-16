"""Provision private Redis and regional OSRM for this checkout. Run on VPS with --apply."""
import sys,os,json,pathlib,subprocess,secrets,hashlib,time,re,urllib.request
ROOT=pathlib.Path(__file__).resolve().parent.parent
if sys.platform!='linux' or ROOT!=pathlib.Path('/var/www/the-property-pillars'):raise SystemExit('Run only in /var/www/the-property-pillars on the Linux VPS')
if '--apply' not in sys.argv:raise SystemExit('Use --apply to configure this project only')
LIVE=ROOT/'.deployment/live';LIVE.mkdir(parents=True,exist_ok=True);LIVE.chmod(0o700)
IMAGE='ghcr.io/project-osrm/osrm-backend:v26.11.0-debian@sha256:e1929ae2818226284d7ef007329098a30851c11528ab3712bc9c8d68da78278b'
def run(args,capture=False):
 result=subprocess.run(args,check=True,capture_output=capture,text=True)
 return result.stdout.strip() if capture else ''
def container(name):
 result=subprocess.run(['docker','inspect',name],capture_output=True,text=True)
 return json.loads(result.stdout)[0] if result.returncode==0 else None
def own_container(name,image,args):
 current=container(name)
 if current:
  if current.get('Config',{}).get('Labels',{}).get('com.thepropertypillar.service')!='live':raise SystemExit('Container name belongs to another service: '+name)
  if not current['State']['Running']:run(['docker','start',name])
  return
 run(['docker','run','-d','--name',name,'--label','com.thepropertypillar.service=live','--restart','unless-stopped',*args,image,*({'tpp-live-redis':['redis-server','/usr/local/etc/redis/redis.conf'],'tpp-osrm':['osrm-routed','--algorithm','mld','/data/region.osrm']}[name])])
env_path=ROOT/'.env';text=env_path.read_text()
def value(key):
 found=re.search(r'^'+re.escape(key)+r'=(.*)$',text,re.M)
 return found.group(1).strip().strip('"').strip("'") if found else ''
backup=LIVE/('env-before-live-'+str(int(time.time())));backup.write_text(text);backup.chmod(0o600)
conf=LIVE/'redis.conf'
if conf.exists():
 redis_password=re.search(r'^requirepass (.+)$',conf.read_text(),re.M).group(1)
else:
 redis_password=secrets.token_hex(32)
 conf.write_text('bind 0.0.0.0\nprotected-mode yes\nport 6379\nsave ""\nappendonly no\nmaxmemory 96mb\nmaxmemory-policy noeviction\nrequirepass '+redis_password+'\n')
 conf.chmod(0o600)
 uid=int(run(['docker','run','--rm','--entrypoint','id','redis:7-alpine','-u','redis'],True));gid=int(run(['docker','run','--rm','--entrypoint','id','redis:7-alpine','-g','redis'],True));os.chown(conf,uid,gid)
own_container('tpp-live-redis','redis:7-alpine',['--memory','128m','--cpus','0.5','-p','127.0.0.1:6380:6379','-v',str(conf)+':/usr/local/etc/redis/redis.conf:ro'])
ping_env={**os.environ,'REDISCLI_AUTH':redis_password}
for attempt in range(20):
 check=subprocess.run(['redis-cli','-h','127.0.0.1','-p','6380','PING'],env=ping_env,capture_output=True,text=True)
 if check.returncode==0 and check.stdout.strip()=='PONG':break
 time.sleep(1)
else:raise SystemExit('Private Redis did not become ready')
print('Private Redis PING passed on loopback port 6380',flush=True)
data=LIVE/'osrm';source=data/'region.osm.pbf';manifest=json.loads((data/'manifest.json').read_text())
if hashlib.sha256(source.read_bytes()).hexdigest()!=manifest['sha256']:raise SystemExit('Regional routing source checksum failed')
if manifest.get('profile')!='driving' or manifest.get('algorithm')!='MLD':raise SystemExit('Unexpected routing source')
run(['docker','pull',IMAGE])
stamp=data/'prepared.json'
if not stamp.exists() or json.loads(stamp.read_text()).get('sha256')!=manifest['sha256']:
 for command in [['osrm-extract','-p','/opt/car.lua','/data/region.osm.pbf','--threads','1'],['osrm-partition','/data/region.osrm','--threads','1'],['osrm-customize','/data/region.osrm','--threads','1']]:
  run(['docker','run','--rm','--memory','768m','--cpus','1','-v',str(data)+':/data',IMAGE,*command])
 stamp.write_text(json.dumps({'sha256':manifest['sha256'],'image':IMAGE,'coverage':manifest.get('bbox')}))
own_container('tpp-osrm',IMAGE,['--memory','768m','--cpus','1','-p','127.0.0.1:5000:5000','-v',str(data)+':/data:ro'])
route_url='http://127.0.0.1:5000/route/v1/driving/76.8666,30.3365;76.875,30.345?overview=full&geometries=geojson'
for attempt in range(30):
 try:
  with urllib.request.urlopen(route_url,timeout=3) as response:route=json.load(response)
  if route.get('code')=='Ok' and len(route.get('routes',[]))>0:break
 except Exception:pass
 time.sleep(1)
else:raise SystemExit('Regional OSRM route health check failed')
print('Regional road routing passed',flush=True)
settings={'NODE_ENV':'production','REDIS_URL':'redis://:'+redis_password+'@127.0.0.1:6380/0','SERVICE_OTP_SECRET':value('SERVICE_OTP_SECRET') or secrets.token_hex(32),'SKILLED_WORKER_INSTANT_SERVICE_ENABLED':'true','SKILLED_WORKER_ARRIVAL_RADIUS_METERS':'300','OSRM_BASE_URL':'http://127.0.0.1:5000','ADMIN_ACCOUNT_SWITCH_ENABLED':'true'}
for path in [env_path,ROOT/'backend/.env']:
 if path!=env_path and not path.exists():continue
 body=path.read_text()
 for key,val in settings.items():
  line=key+'='+json.dumps(val)
  if re.search(r'^'+key+r'=.*$',body,re.M):body=re.sub(r'^'+key+r'=.*$',lambda _:line,body,flags=re.M)
  else:body+='\n'+line+'\n'
 path.write_text(body);path.chmod(0o600)
# Add the websocket upgrade only to the existing Property Pillar vhost.
sites=[]
for file in pathlib.Path('/etc/nginx/sites-enabled').iterdir():
 try:
  body=file.read_text()
  if re.search(r'server_name\s+[^;]*\bthepropertypillar\.com\b',body):sites.append(file.resolve())
 except (OSError,UnicodeError):pass
sites=list(dict.fromkeys(sites))
if len(sites)!=1:raise SystemExit('Could not uniquely identify the Property Pillar nginx vhost')
site=sites[0];original=site.read_text()
if '/api/v1/services/socket.io/' not in original:
 block='''location ^~ /api/v1/services/socket.io/ {
        proxy_pass http://127.0.0.1:4301;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        proxy_buffering off;
    }

    '''
 updated,count=re.subn(r'location\s+(?:\^~\s+)?/api/v1/\s*\{',lambda match:block+match.group(0),original)
 if not count:raise SystemExit('No API location found in the Property Pillar vhost')
 (LIVE/'nginx-before-websocket.conf').write_text(original);site.write_text(updated)
 try:run(['nginx','-t'])
 except Exception:site.write_text(original);raise
 run(['systemctl','reload','nginx'])
print(json.dumps({'redis':True,'instantTracking':True,'adminSwitcher':True,'arrivalRadiusMeters':300,'routingCoverage':manifest.get('bbox')}),flush=True)
(ROOT/'.deployment/verify-live-once').touch(mode=0o600)
