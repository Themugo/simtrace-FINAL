const base=(process.env.STAGING_API_URL||'').replace(/\/$/,'');
if(!base){console.log(JSON.stringify({status:'NOT_RUN',reason:'STAGING_API_URL is not configured'}));process.exit(0);}
const results=[];
async function check(name,path,options={}){try{const r=await fetch(`${base}${path}`,options);const text=await r.text();results.push({name,status:r.status,pass:r.ok,body:text.slice(0,500)});}catch(e){results.push({name,pass:false,error:e.message});}}
await check('health','/api/health');
if(process.env.STAGING_ACCESS_TOKEN){const h={Authorization:`Bearer ${process.env.STAGING_ACCESS_TOKEN}`};await check('auth-me','/api/auth/me',{headers:h});await check('intelligence-search','/api/intelligence/search?query=test',{headers:h});await check('live-status','/api/live/status',{headers:h});await check('ai-alerts','/api/ai/alerts',{headers:h});}
console.log(JSON.stringify({status:results.every(r=>r.pass)?'PASS':'FAIL',base,results},null,2));process.exit(results.every(r=>r.pass)?0:2);
