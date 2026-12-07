const T={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',json:'application/json',xml:'application/xml',txt:'text/plain',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',svg:'image/svg+xml',woff2:'font/woff2',pdf:'application/pdf',ico:'image/x-icon'};
// Root pages are a mirror of thinkgreen-az.netlify.app (fictional Mesa Wren demo). They may be framed only by arroyomarketing.com.
// /p/<slug> lead previews keep exactly the old behavior (no extra headers).
const FRAME={'Content-Security-Policy':"frame-ancestors 'self' https://arroyomarketing.com https://www.arroyomarketing.com"};
// Demo form endpoint: forwards to the original Netlify lead function, which emails the owner and the
// customer (Gmail SMTP) and adds the lead to the Google Sheet only when the customer ticks the opt-in box.
const LEAD_UPSTREAM='https://thinkgreen-az.netlify.app/api/lead';
const UPSTREAM_ORIGIN='https://thinkgreen-az.netlify.app';
const ALLOWED_ORIGINS=['https://demo.tryarroyo.com'];
function j(obj,status,extra){return new Response(JSON.stringify(obj),{status:status||200,headers:{'content-type':T.json,'cache-control':'no-store','x-content-type-options':'nosniff',...(extra||{})}});}
async function lead(req,extra){
  if(req.method!=='POST') return j({ok:false,error:'Method not allowed.'},405,{Allow:'POST',...extra});
  const origin=req.headers.get('origin')||'';
  if(!ALLOWED_ORIGINS.includes(origin)) return j({ok:false,error:'Request origin is not allowed.'},403,extra);
  const ct=(req.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(ct!=='application/json'&&ct!=='application/x-www-form-urlencoded') return j({ok:false,error:'Unsupported request format.'},415,extra);
  const body=await req.arrayBuffer();
  if(body.byteLength>64*1024) return j({ok:false,error:'Request is too large.'},413,extra);
  try{
    const r=await fetch(LEAD_UPSTREAM,{method:'POST',body,headers:{'content-type':req.headers.get('content-type'),'origin':UPSTREAM_ORIGIN,'accept':'application/json','user-agent':(req.headers.get('user-agent')||'').slice(0,200),'x-demo-proxy':'demo.tryarroyo.com'}});
    const text=await r.text();
    let out; try{out=JSON.parse(text);}catch(e){out={ok:false,error:'Lead routing is temporarily unavailable.'};}
    return j(out,r.status,extra);
  }catch(e){
    return j({ok:false,error:'Lead routing is temporarily unavailable.'},503,extra);
  }
}
async function serve(req, env) {
  const u=new URL(req.url); let p=decodeURIComponent(u.pathname);
  const isPreview=p.startsWith('/p/');
  const extra=isPreview?{}:FRAME;
  if(!isPreview && u.pathname==='/api/lead') return lead(req,extra);
  if(p.endsWith('/')) p+='index.html';
  let tries=[p]; if(!/\.[a-z0-9]+$/i.test(p)) tries=[p+'.html',p+'/index.html'];
  for(const k of tries){ const v=await env.SITE.get(k,{type:'arrayBuffer',cacheTtl:300}); if(v){ const ext=k.split('.').pop().toLowerCase(); return new Response(v,{headers:{'content-type':T[ext]||'application/octet-stream','cache-control':ext==='html'?'public, max-age=60':'public, max-age=86400',...extra}}); } }
  const nf=await env.SITE.get('/404.html',{type:'arrayBuffer'})||await env.SITE.get('/index.html',{type:'arrayBuffer'});
  return new Response(nf,{status:404,headers:{'content-type':T.html,...extra}});
}

// ---------------------------------------------------------------------------------------------------
// Preview open counts (added Dec 7, 2026). serve() above is unchanged. Everything below is a wrapper.
// Each GET of a /p/<slug> HTML page that serve() answers with 200 adds 1 to the KV key
// view:<slug>:<YYYY-MM-DD in America/Phoenix>. The write runs in ctx.waitUntil after the response is
// returned, and every error is swallowed, so counting can never slow or break a preview.
// Not counted: non-GET, bot and fetcher user agents, link prefetches, and X-Arroyo-Check: 1 requests.
// Storage: the VIEWS KV binding if it exists, otherwise SITE. Keys never start with "/", so they can
// never collide with a served path. Count keys expire after 180 days.
// Read back: GET /__views?date=YYYY-MM-DD with header X-Arroyo-Views-Key set to the VIEWS_KEY secret.
// The endpoint answers 404 until VIEWS_KEY is set. The value lives only in the Worker secret.
// Free plan guard: at most VIEW_SLUG_DAY_CAP writes per slug per day (default 25), and each isolate
// stops writing after VIEW_WRITE_CAP writes in a day (default 300). Both can be set as Worker vars.
// ---------------------------------------------------------------------------------------------------
const VIEW_TTL=180*24*3600;
const BOT_UA=/bot|crawl|spider|slurp|scrap|headless|phantom|puppeteer|playwright|selenium|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|statuscake|preview|unfurl|embed|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegram|discord|slack|skype|redditbot|vkshare|quora|outbrain|bitly|tumblr|curl|wget|python|aiohttp|httpx|requests|go-http|okhttp|java\/|apache-httpclient|libwww|perl|ruby|node-fetch|undici|axios|got\/|postman|insomnia|httpie|powershell|winhttp|validator|checker|scanner|fetcher|proofpoint|mimecast|barracuda|safelinks|urldefense|google-inspectiontool|googleother|feedfetcher|mediapartners|adsbot|bingpreview|yandex|baidu|bytespider|petalbot|semrush|ahrefs|mj12|dotbot|gptbot|chatgpt|oai-searchbot|claude|anthropic|perplexity|ccbot|amazonbot|applebot/i;
let viewWrites={date:'',n:0};
function phoenixDate(d){
  try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Phoenix',year:'numeric',month:'2-digit',day:'2-digit'}).format(d||new Date());}
  catch(e){return new Date((d||new Date()).getTime()-7*3600*1000).toISOString().slice(0,10);} // Phoenix is UTC-7 all year
}
function viewSlug(pathname){
  const m=/^\/p\/([^/]+)(?:\/|$)/.exec(pathname); if(!m) return '';
  let s; try{s=decodeURIComponent(m[1]);}catch(e){return '';}
  s=s.replace(/\.html$/i,'').toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,99}$/.test(s)?s:'';
}
function isCountable(req,res){
  if(req.method!=='GET'||res.status!==200) return false;
  if((res.headers.get('content-type')||'').indexOf('text/html')!==0) return false;
  const h=req.headers;
  if((h.get('x-arroyo-check')||'').trim()==='1') return false;
  if(/prefetch|prerender/i.test((h.get('sec-purpose')||'')+' '+(h.get('purpose')||'')+' '+(h.get('x-moz')||''))) return false;
  const ua=h.get('user-agent')||'';
  if(ua.length<20||BOT_UA.test(ua)) return false;
  return true;
}
function capVar(v,def){const n=parseInt(v,10); return n>0?n:def;}
async function countView(env,slug){
  let held=null;
  try{
    const kv=env.VIEWS||env.SITE; if(!kv||typeof kv.put!=='function') return;
    const date=phoenixDate();
    if(viewWrites.date!==date) viewWrites={date,n:0};
    if(viewWrites.n>=capVar(env.VIEW_WRITE_CAP,300)) return;
    held=viewWrites; held.n++; // reserve the write before any await, so overlapping requests cannot pass the cap together
    const key='view:'+slug+':'+date;
    const cur=parseInt(await kv.get(key),10)||0; // read then write, so two opens in the same second can count as one
    if(cur>=capVar(env.VIEW_SLUG_DAY_CAP,25)){held.n--; held=null; return;}
    const c=cur+1;
    held=null; // the reservation is now spent on this write
    await kv.put(key,String(c),{expirationTtl:VIEW_TTL,metadata:{c}});
  }catch(e){if(held) held.n--;} // a failed count is dropped, never surfaced
}
function sameSecret(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!a||!b) return false;
  let diff=a.length^b.length;
  for(let i=0;i<b.length;i++) diff|=(a.charCodeAt(i%Math.max(a.length,1))||0)^b.charCodeAt(i);
  return diff===0;
}
async function views(req,env){
  const nf=()=>new Response('Not found',{status:404,headers:{'content-type':T.txt,'cache-control':'no-store'}});
  if(!env.VIEWS_KEY) return nf();
  if(req.method!=='GET') return j({ok:false,error:'Method not allowed.'},405,{Allow:'GET'});
  if(!sameSecret(req.headers.get('x-arroyo-views-key')||'',String(env.VIEWS_KEY))) return j({ok:false,error:'Unauthorized.'},401);
  const date=new URL(req.url).searchParams.get('date')||phoenixDate();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return j({ok:false,error:'Use date=YYYY-MM-DD.'},400);
  const kv=env.VIEWS||env.SITE;
  const counts={}; let total=0, cursor;
  try{
    do{
      const r=await kv.list({prefix:'view:',cursor});
      for(const k of r.keys){
        if(!k.name.endsWith(':'+date)) continue;
        const slug=k.name.slice(5,-(date.length+1));
        let c=k.metadata?Number(k.metadata.c):NaN;
        if(!Number.isFinite(c)) c=parseInt(await kv.get(k.name),10)||0;
        counts[slug]=c; total+=c;
      }
      cursor=r.list_complete?undefined:r.cursor;
    }while(cursor);
  }catch(e){return j({ok:false,error:'Counts are unavailable right now.'},503);}
  return j({ok:true,date,timezone:'America/Phoenix',total,counts});
}
export default { async fetch(req, env, ctx) {
  let path='';
  try{path=new URL(req.url).pathname;}catch(e){}
  if(path==='/__views') return views(req,env);
  const res=await serve(req,env);
  try{
    const slug=viewSlug(path);
    if(slug&&isCountable(req,res)){
      const job=countView(env,slug);
      if(ctx&&typeof ctx.waitUntil==='function') ctx.waitUntil(job); else job.catch(()=>{});
    }
  }catch(e){}
  return res;
}};
