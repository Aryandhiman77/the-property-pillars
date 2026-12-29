import assert from 'node:assert/strict';
import {resolve,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import net from 'node:net';

assert.equal(process.env.NODE_ENV,'test','The test bootstrap must never run in the application runtime.');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const database=new URL(process.env.DATABASE_URL||'postgresql://test:test@127.0.0.1:1/tpp_test_unit');
const loopback=host=>['localhost','::1','[::1]'].includes(String(host).toLowerCase())||/^127\.\d+\.\d+\.\d+$/.test(String(host));
assert(loopback(database.hostname),'Tests require a loopback database; remote databases are forbidden.');
assert(/^tpp_(test|rehearsal)_/.test(decodeURIComponent(database.pathname.slice(1))),'Tests require a separately named tpp_test_* or tpp_rehearsal_* database.');
if(Object.entries(process.env).some(([key,value])=>key.startsWith('RUN_')&&value==='1'))assert.notEqual(database.port,'1','Opt-in integrations need an explicit isolated test database.');
process.env.DATABASE_URL=database.toString();
const uploads=resolve(process.env.UPLOAD_ROOT||resolve(root,'tmp','test-run-'+process.pid,'uploads'));
const uploadRelative=relative(resolve(root,'tmp'),uploads);
assert(uploadRelative&&!uploadRelative.startsWith('..')&&!isAbsolute(uploadRelative),'Test uploads must stay inside the ignored project tmp directory.');
process.env.UPLOAD_ROOT=uploads;
process.env.BILLING_CONFIG_FILE=resolve(root,'tmp','test-run-'+process.pid,'billing.json');
process.env.REDIS_URL='';

// Prevent the ordinary API dotenv loader from filling real provider credentials.
for(const key of ['GOOGLE_OAUTH_CLIENT_ID','GOOGLE_OAUTH_CLIENT_SECRET','GOOGLE_OAUTH_REDIRECT_URI','GOOGLE_TRANSLATION_API_KEY','MAPBOX_GEOCODING_TOKEN','GEMINI_API_KEY','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_MESSAGING_SERVICE_SID','RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET'])process.env[key]='';
process.env.SMTP_HOST='127.0.0.1';process.env.SMTP_PORT='1';
process.env.SMTP_USER='test';process.env.SMTP_PASSWORD='test';process.env.SMTP_FROM='tests@example.invalid';
const originalFetch=globalThis.fetch;
globalThis.fetch=function(input,options){
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 assert(loopback(url.hostname),'External delivery is blocked in tests; install a provider mock.');
 return originalFetch.call(this,input,options);
};
const originalConnect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
 const first=Array.isArray(args[0])?args[0][0]:args[0];
 const host=first&&typeof first==='object'?first.host:(typeof first==='number'||typeof first==='string'&&/^\d+$/.test(first))&&typeof args[1]==='string'?args[1]:undefined;
 assert(host===undefined||loopback(host),'External socket delivery is blocked in tests; install a provider mock.');
 return originalConnect.apply(this,args);
};
