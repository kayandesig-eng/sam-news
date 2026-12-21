import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createHash } from 'node:crypto';
import https from 'node:https';

const MAX_BYTES = 1_000_000;
const MAX_ITEMS = 20;
const TIMEOUT_MS = 8_000;

function ipv4Private(ip: string) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 ||
    (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}
function ipv6Private(ip: string) {
  const x = ip.toLowerCase().split('%')[0];
  return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') ||
    /^fe[89ab]/.test(x) || x.startsWith('ff') || x.startsWith('::ffff:') || x === '2001:db8';
}
async function validatePublicHttps(raw: string): Promise<{url:URL; addresses:Array<{address:string;family:number}>}> {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname || url.port && url.port !== '443') throw new Error('يُقبل رابط HTTPS عام فقط دون بيانات دخول أو منفذ مخصص.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('اسم المضيف محلي وغير مسموح.');
  const family = isIP(host);
  let addresses:Array<{address:string;family:number}>;
  if (family) addresses=[{address:host,family}];
  else addresses=await lookup(host,{all:true,verbatim:true});
  if (!addresses.length || addresses.some(r => r.family===4 ? ipv4Private(r.address) : ipv6Private(r.address))) throw new Error('عنوان IP خاص أو محجوز غير مسموح.');
  return {url,addresses};
}
function requestPinned(url:URL, addresses:Array<{address:string;family:number}>):Promise<{status:number;headers:import('node:http').IncomingHttpHeaders;body:string}> {
  return new Promise((resolve,reject)=>{
    const selected=addresses[0]; let settled=false;
    const req=https.request(url,{method:'GET',headers:{accept:'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9'},servername:url.hostname,lookup:((_hostname:string,_options:unknown,callback:(err:NodeJS.ErrnoException|null,address:string,family:number)=>void)=>callback(null,selected.address,selected.family)) as import('node:dns').LookupFunction},res=>{
      const chunks:Buffer[]=[];let size=0;
      res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>MAX_BYTES){req.destroy(new Error('حجم الموجز تجاوز 1 ميغابايت.'));return;}chunks.push(chunk);});
      res.on('end',()=>{if(settled)return;settled=true;resolve({status:res.statusCode??0,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')});});
    });
    req.setTimeout(TIMEOUT_MS,()=>req.destroy(new Error('انتهت مهلة الاتصال بالموجز.')));
    req.on('error',e=>{if(!settled){settled=true;reject(e);}});req.end();
  });
}
async function safeFetch(raw: string): Promise<string> {
  let current=raw;
  for(let hop=0;hop<=3;hop++){
    const {url,addresses}=await validatePublicHttps(current);
    const response=await requestPinned(url,addresses);
    if([301,302,303,307,308].includes(response.status)){
      const location=response.headers.location;
      if(!location||hop===3)throw new Error('عدد تحويلات الرابط تجاوز الحد المسموح.');
      current=new URL(location,url).toString();continue;
    }
    if(response.status<200||response.status>=300)throw new Error(`تعذر جلب الموجز (HTTP ${response.status}).`);
    const type=String(response.headers['content-type']??'').toLowerCase();
    if(!(type.includes('xml')||type.includes('rss')||type.includes('atom')||type.includes('text/plain')))throw new Error('نوع محتوى الموجز ليس XML/RSS.');
    if(/<!DOCTYPE|<!ENTITY/i.test(response.body))throw new Error('الموجز يحتوي تعريفات XML غير مسموحة.');
    return response.body;
  }
  throw new Error('تعذر جلب الموجز بأمان.');
}
function decodeXml(s: string) { return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e:string) => { const x=e.toLowerCase(); if(x==='amp')return '&';if(x==='lt')return '<';if(x==='gt')return '>';if(x==='quot')return '"';if(x==='apos')return "'";const n=x.startsWith('#x')?parseInt(x.slice(2),16):parseInt(x.slice(1),10);return Number.isFinite(n)&&n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim(); }
function tag(block:string, name:string) { const m=block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}\\s*>`,'i')); return m?decodeXml(m[1]):''; }
export type FeedItem = { title:string; link:string; summary:string; date:Date|null; key:string };
export async function readFeed(feedUrl:string):Promise<FeedItem[]> {
  const xml=await safeFetch(feedUrl);
  if(!/<(?:rss|feed|rdf:RDF)\b/i.test(xml)) throw new Error('لم يتم العثور على بنية RSS أو Atom معروفة.');
  const blocks=[...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].slice(0,MAX_ITEMS);
  const out:FeedItem[]=[];
  for(const m of blocks){const b=m[2];const title=tag(b,'title');let link=tag(b,'link');if(!link){const lm=b.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i);link=lm?lm[1]:'';}const summary=tag(b,'description')||tag(b,'summary')||tag(b,'content:encoded')||tag(b,'content');const rawDate=tag(b,'pubDate')||tag(b,'published')||tag(b,'updated')||tag(b,'dc:date');let date=rawDate?new Date(rawDate):null;if(date&&!Number.isFinite(date.getTime()))date=null;
    if(!title||!link)continue;try{const u=new URL(link,feedUrl);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)continue;link=u.toString();}catch{continue;}
    const key=createHash('sha256').update(link).digest('hex');out.push({title:title.slice(0,390),link,summary:summary.slice(0,700),date,key});
  }
  return out;
}
