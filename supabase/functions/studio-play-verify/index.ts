// Google Play subscription verification endpoint; deployed with billing disabled by default.
// Test-only until production renewal/refund reconciliation is implemented.
// Never grant live membership or accept non-test purchases.
const origin = 'https://apanambusiness-ship-it.github.io';
const cors = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers':'authorization,apikey,content-type', 'Access-Control-Allow-Methods':'POST,OPTIONS', 'Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
const encoder=new TextEncoder();
const b64url=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function googleToken() {
  const account=JSON.parse(Deno.env.get('PLAY_SERVICE_ACCOUNT_JSON')||'null');
  if(!account?.client_email||!account?.private_key)throw Error('Google Play credentials unavailable');
  const header=b64url(encoder.encode(JSON.stringify({alg:'RS256',typ:'JWT'})));
  const now=Math.floor(Date.now()/1000);
  const payload=b64url(encoder.encode(JSON.stringify({iss:account.client_email,scope:'https://www.googleapis.com/auth/androidpublisher',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3000})));
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const signature=b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(header+'.'+payload))));
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:header+'.'+payload+'.'+signature}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Google Play authorization failed');
  const token=await response.json();
  if(!token.access_token)throw Error('Google Play access token unavailable');
  return String(token.access_token);
}
async function accountBinding(userId:string, secret:string) {
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('apanam-play:v1:'+userId))));
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return reply({error:'Method not allowed'},405);
  if(Deno.env.get('PLAY_BILLING_ENABLED')!=='true'||Deno.env.get('PLAY_BILLING_TEST_ONLY')!=='true')return reply({error:'Play billing verification not enabled'},503);
  const authorization=req.headers.get('authorization')||'';
  if(!/^Bearer\s+\S+$/.test(authorization))return reply({error:'Login required'},401);
  const url=Deno.env.get('SUPABASE_URL');
  const anon=Deno.env.get('SUPABASE_ANON_KEY')||JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default;
  const secret=Deno.env.get('PLAY_ACCOUNT_BINDING_SECRET')||'';
  if(!url||!anon||secret.length<32)return reply({error:'Server not configured'},503);
  try{
    const body=await req.text();
    if(body.length>12000)return reply({error:'Request too large'},413);
    const {action='verify',purchaseToken}=JSON.parse(body);
    if(action!=='prepare'&&action!=='verify')return reply({error:'Invalid action'},400);
    if(action==='verify'&&(typeof purchaseToken!=='string'||purchaseToken.length<8||purchaseToken.length>4096||!/^[A-Za-z0-9._:-]+$/.test(purchaseToken)))return reply({error:'Invalid purchase token'},400);
    const auth=await fetch(url+'/auth/v1/user',{headers:{apikey:anon,Authorization:authorization},signal:AbortSignal.timeout(10000)});
    if(!auth.ok)return reply({error:'Login expired'},401);
    const user=await auth.json();
    if(!user?.id)return reply({error:'Login required'},401);
    const testers=(Deno.env.get('PLAY_BILLING_TEST_USER_IDS')||'').split(',').map(x=>x.trim()).filter(Boolean);
    if(!testers.includes(user.id))return reply({error:'Play test account not authorized'},403);
    const binding=await accountBinding(user.id,secret);
    const access=await googleToken();
    if(action==='prepare'){
      const catalog=await fetch('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/in.apanam.studio/subscriptions/apanam_premium_monthly',{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(12000)});
      if(!catalog.ok)return reply({error:'Play subscription catalog unavailable'},503);
      const product=await catalog.json();
      if(!Array.isArray(product.basePlans)||!product.basePlans.some((p:Record<string,unknown>)=>p.basePlanId==='monthly-auto'&&p.state==='ACTIVE'&&p.autoRenewingBasePlanType))return reply({error:'Monthly Play plan not active'},503);
      return reply({ready:true,testOnly:true,accountBinding:binding});
    }
    const endpoint='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/in.apanam.studio/purchases/subscriptionsv2/tokens/'+encodeURIComponent(purchaseToken);
    const result=await fetch(endpoint,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(15000)});
    if(!result.ok)return reply({error:'Google Play verification unsuccessful'},502);
    const purchase=await result.json();
    if(!purchase.testPurchase)return reply({error:'Only Google Play license test purchases are supported'},403);
    if(purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId!==binding)return reply({error:'Purchase account mismatch'},403);
    const items=Array.isArray(purchase.lineItems)?purchase.lineItems:[];
    const item=items.find((x:Record<string,unknown>)=>x.productId==='apanam_premium_monthly' && typeof x.expiryTime==='string' && x.autoRenewingPlan && (x.offerDetails as Record<string,unknown>|undefined)?.basePlanId==='monthly-auto');
    if(!item)return reply({error:'Subscription product mismatch'},403);
    const expiry=Date.parse(item.expiryTime);
    const state=String(purchase.subscriptionState||'');
    const eligible=purchase.subscriptionState!=='SUBSCRIPTION_STATE_PENDING' && ['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED'].includes(state) && Number.isFinite(expiry) && expiry>Date.now();
    if(eligible && purchase.acknowledgementState==='ACKNOWLEDGEMENT_STATE_PENDING'){
      const acknowledge='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/in.apanam.studio/purchases/subscriptions/apanam_premium_monthly/tokens/'+encodeURIComponent(purchaseToken)+':acknowledge';
      const ack=await fetch(acknowledge,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(12000)});
      if(!ack.ok)return reply({error:'Subscription acknowledgement failed; retry verification'},503);
    }
    return reply({verified:true,test:true,active:false,testEligible:eligible,expiresAt:item.expiryTime,state,acknowledgementRequired:false});
  }catch{return reply({error:'Verification unavailable'},503);}
});
