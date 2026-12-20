// Production candidate: explicit live opt-in and distinct test isolation.
// Do not enable live until authenticated lifecycle reconciliation is installed and tested.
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
const productId='apanam_premium_monthly';
const basePlanId='monthly-auto';
const googleBase='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/in.apanam.studio';
const eligibleStates=new Set(['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED']);
function validToken(t:unknown):t is string { return typeof t==='string'&&t.length>=8&&t.length<=4096&&/^[A-Za-z0-9._:-]+$/.test(t); }
function purchaseDetails(purchase:any) {
  const item=(Array.isArray(purchase.lineItems)?purchase.lineItems:[]).find((x:any)=>x.productId===productId&&x.autoRenewingPlan&&x.offerDetails?.basePlanId===basePlanId&&typeof x.expiryTime==='string');
  if(!item||!Number.isFinite(Date.parse(item.expiryTime)))return null;
  const state=String(purchase.subscriptionState||'');
  return {expiryTime:item.expiryTime,state,eligible:eligibleStates.has(state)&&Date.parse(item.expiryTime)>Date.now()};
}
async function getPurchase(token:string,access:string) {
  return fetch(googleBase+'/purchases/subscriptionsv2/tokens/'+encodeURIComponent(token),{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(15000)});
}
function serviceHeaders(key:string) {return {apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};}
async function storePurchase(url:string,key:string,user:string,token:string,details:ReturnType<typeof purchaseDetails>,observedAt:string) {
  if(!details)return false;
  const response=await fetch(url+'/rest/v1/rpc/studio_play_record_purchase_v2',{method:'POST',headers:serviceHeaders(key),body:JSON.stringify({p_user_id:user,p_purchase_token:token,p_product_id:productId,p_expiry_time:details.expiryTime,p_subscription_state:details.state,p_is_eligible:details.eligible,p_observed_at:observedAt}),signal:AbortSignal.timeout(10000)});
  return response.ok&&await response.json()===true;
}
async function sameSecret(supplied:string,expected:string) {
  const a=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(supplied)));
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(expected)));
  let diff=0; for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
  return diff===0;
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return reply({error:'Method not allowed'},405);
  const testOnly=Deno.env.get('PLAY_BILLING_TEST_ONLY')==='true';
  const reconciliationSecret=Deno.env.get('PLAY_RECONCILE_SECRET')||'';
  const live=Deno.env.get('PLAY_BILLING_TEST_ONLY')==='false'&&Deno.env.get('PLAY_BILLING_PRODUCTION_ENABLED')==='true'&&reconciliationSecret.length>=32;
  if(Deno.env.get('PLAY_BILLING_ENABLED')!=='true'||(!testOnly&&!live))return reply({error:'Play billing verification not enabled'},503);
  const authorization=req.headers.get('authorization')||'';
  const url=Deno.env.get('SUPABASE_URL');
  const anon=Deno.env.get('SUPABASE_ANON_KEY')||JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default;
  const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
  const secret=Deno.env.get('PLAY_ACCOUNT_BINDING_SECRET')||'';
  if(!url||!anon||secret.length<32||(live&&!service))return reply({error:'Server not configured'},503);
  try{
    const body=await req.text();
    if(body.length>12000)return reply({error:'Request too large'},413);
    const {action='verify',purchaseToken,protocol}=JSON.parse(body);
    if(!['prepare','verify','reconcile'].includes(action))return reply({error:'Invalid action'},400);
    if(action!=='prepare'&&!validToken(purchaseToken))return reply({error:'Invalid purchase token'},400);
    // Called only by an authenticated server-side RTDN relay or scheduler, never by the browser.
    if(action==='reconcile'){
      if(reconciliationSecret.length<32||!authorization.startsWith('Bearer ')||!await sameSecret(authorization.slice(7),reconciliationSecret))return reply({error:'Not authorized'},403);
      // In test mode confirm the event against Play, without writing any live entitlement.
      if(testOnly){
        const result=await getPurchase(purchaseToken,await googleToken());
        if(!result.ok)return reply({error:'Google Play test lookup unavailable'},503);
        const purchase=await result.json();
        if(!purchase?.testPurchase||typeof purchase.testPurchase!=='object'||Array.isArray(purchase.testPurchase))return reply({error:'Expected a license test'},403);
        return reply({updated:false,reason:'license_test'});
      }
      if(!live)return reply({error:'Not authorized'},403);
      const lookup=await fetch(url+'/rest/v1/studio_play_purchases?select=user_id,expiry_time&purchase_token=eq.'+encodeURIComponent(purchaseToken)+'&limit=1',{headers:serviceHeaders(service),signal:AbortSignal.timeout(10000)});
      if(!lookup.ok)return reply({error:'Purchase lookup unavailable'},503);
      const rows=await lookup.json();
      if(!Array.isArray(rows)||rows.length!==1)return reply({updated:false,reason:'unregistered_purchase'},200);
      const access=await googleToken();
      const observedAt=new Date().toISOString();
    const result=await getPurchase(purchaseToken,access);
      if(!result.ok)return reply({error:'Google Play reconciliation unavailable'},503);
      const purchase=await result.json();
      if(purchase.testPurchase!==undefined||purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId!==await accountBinding(rows[0].user_id,secret))return reply({error:'Purchase account mismatch'},403);
      const details=purchaseDetails(purchase);
      if(!details)return reply({error:'Subscription product mismatch'},403);
      // Acknowledge after durable recording on initial verify, never during background refresh.
      if(details.eligible&&purchase.acknowledgementState!=='ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED')return reply({error:'Purchase acknowledgement pending'},503);
      if(!await storePurchase(url,service,rows[0].user_id,purchaseToken,details,observedAt))return reply({error:'Purchase update unavailable'},503);
      return reply({updated:true,active:details.eligible,state:details.state});
    }
    if(!/^Bearer\s+\S+$/.test(authorization))return reply({error:'Login required'},401);
    // Old v9 checkout explicitly checks testOnly. Production clients must opt in to this protocol.
    if(live&&protocol!=='production-v1')return reply({error:'Update app for production billing'},409);
    const auth=await fetch(url+'/auth/v1/user',{headers:{apikey:anon,Authorization:authorization},signal:AbortSignal.timeout(10000)});
    if(!auth.ok)return reply({error:'Login expired'},401);
    const user=await auth.json();
    if(!user?.id)return reply({error:'Login required'},401);
    const testers=(Deno.env.get('PLAY_BILLING_TEST_USER_IDS')||'').split(',').map(x=>x.trim()).filter(Boolean);
    if(testOnly&&!testers.includes(user.id))return reply({error:'Play test account not authorized'},403);
    const binding=await accountBinding(user.id,secret);
    const access=await googleToken();
    if(action==='prepare'){
      const catalog=await fetch(googleBase+'/subscriptions/'+productId,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(12000)});
      if(!catalog.ok)return reply({error:'Play subscription catalog unavailable'},503);
      const product=await catalog.json();
      if(!Array.isArray(product.basePlans)||!product.basePlans.some((p:any)=>p.basePlanId===basePlanId&&p.state==='ACTIVE'&&p.autoRenewingBasePlanType))return reply({error:'Monthly Play plan not active'},503);
      return reply({ready:true,testOnly,accountBinding:binding,production:live});
    }
    const observedAt=new Date().toISOString();
    const result=await getPurchase(purchaseToken,access);
    if(!result.ok)return reply({error:'Google Play verification unsuccessful'},502);
    const purchase=await result.json();
    const isTest=purchase.testPurchase!==undefined;
    if(testOnly&&!isTest)return reply({error:'Only Google Play license test purchases are supported'},403);
    if(isTest&&!testers.includes(user.id))return reply({error:'Play test account not authorized'},403);
    if(purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId!==binding)return reply({error:'Purchase account mismatch'},403);
    const details=purchaseDetails(purchase);
    if(!details)return reply({error:'Subscription product mismatch'},403);
    // Keep test purchases out of the production table. Persist an ineligible row before ack
    // so a failed acknowledgement never grants access; retries remain idempotent.
    if(!isTest&&details.eligible&&purchase.acknowledgementState==='ACKNOWLEDGEMENT_STATE_PENDING'){
      if(!await storePurchase(url,service,user.id,purchaseToken,{...details,eligible:false},observedAt))return reply({error:'Purchase storage unavailable'},503);
    }
    if(details.eligible&&purchase.acknowledgementState==='ACKNOWLEDGEMENT_STATE_PENDING'){
      const ack=await fetch(googleBase+'/purchases/subscriptions/'+productId+'/tokens/'+encodeURIComponent(purchaseToken)+':acknowledge',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(12000)});
      if(!ack.ok)return reply({error:'Subscription acknowledgement failed; retry verification'},503);
    }else if(details.eligible&&purchase.acknowledgementState!=='ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'){
      return reply({error:'Unrecognized acknowledgement status'},503);
    }
    if(!isTest&&!await storePurchase(url,service,user.id,purchaseToken,details,observedAt))return reply({error:'Purchase storage unavailable'},503);
    return reply({verified:true,test:isTest,active:!isTest&&details.eligible,testEligible:isTest&&details.eligible,expiresAt:details.expiryTime,state:details.state,acknowledgementRequired:false});
  }catch{return reply({error:'Verification unavailable'},503);}
});
