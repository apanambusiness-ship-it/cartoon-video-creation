// Google Pub/Sub authenticated push relay. Configure verify_jwt=false for this
// endpoint; Google OIDC JWT is independently verified before any request.
const answer=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
const decode=(value:string)=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
const parse=(value:string)=>JSON.parse(new TextDecoder().decode(decode(value)));
async function verifiedGoogleToken(raw:string,audience:string,email:string){
  if(raw.length>16000)return false;
  const parts=raw.split('.');
  if(parts.length!==3)return false;
  const [h,p,s]=parts,header=parse(h),payload=parse(p),now=Math.floor(Date.now()/1000);
  if(header.alg!=='RS256'||typeof header.kid!=='string'||!['https://accounts.google.com','accounts.google.com'].includes(payload.iss)||payload.aud!==audience||payload.email!==email||payload.email_verified!==true||typeof payload.exp!=='number'||payload.exp<=now||typeof payload.iat!=='number'||payload.iat>now+60)return false;
  const result=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(10000)});
  if(!result.ok)throw Error('Google keys unavailable');
  const {keys}=await result.json();
  const jwk=keys?.find((k:any)=>k.kid===header.kid&&k.kty==='RSA'&&k.alg==='RS256');
  if(!jwk)return false;
  const publicKey=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5',publicKey,decode(s),new TextEncoder().encode(h+'.'+p));
}
Deno.serve(async req=>{
  if(req.method!=='POST')return answer(405);
  const audience=Deno.env.get('PLAY_RTDN_AUDIENCE'),email=Deno.env.get('PLAY_RTDN_PUSH_EMAIL'),subscription=Deno.env.get('PLAY_RTDN_SUBSCRIPTION'),secret=Deno.env.get('PLAY_RECONCILE_SECRET'),url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY');
  if(!audience||!email||!subscription||!secret||secret.length<32||!url||!anon)return answer(503);
  try{
    const auth=req.headers.get('authorization')||'';
    if(!auth.startsWith('Bearer ')||!await verifiedGoogleToken(auth.slice(7),audience,email))return answer(401);
    const raw=await req.text();
    if(raw.length>50000)return answer(413);
    const envelope=JSON.parse(raw);
    if(envelope.subscription!==subscription)return answer(403);
    if(typeof envelope.message?.data!=='string')return answer(400);
    const event=parse(envelope.message.data);
    if(event.packageName!=='in.apanam.studio')return answer(204);
    if(event.testNotification)return answer(204);
    const token=event.subscriptionNotification?.purchaseToken||event.voidedPurchaseNotification?.purchaseToken;
    if(typeof token!=='string'||token.length<8||token.length>4096||!/^[A-Za-z0-9._:-]+$/.test(token))return answer(204);
    // Only use the token as a lookup hint. Never trust notification type as entitlement.
    const result=await fetch(url+'/functions/v1/studio-play-verify',{method:'POST',headers:{Authorization:'Bearer '+secret,apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({action:'reconcile',purchaseToken:token}),signal:AbortSignal.timeout(45000)});
    if(!result.ok)return answer(503); // Pub/Sub retries delivery.
    return answer(204);
  }catch{return answer(503);}
});
