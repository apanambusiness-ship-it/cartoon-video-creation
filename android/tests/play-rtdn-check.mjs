import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
const env = new Map(Object.entries({
 PLAY_RTDN_AUDIENCE:'https://mock.invalid/functions/v1/studio-play-rtdn',
 PLAY_RTDN_PUSH_EMAIL:'push@mock.invalid',PLAY_RTDN_SUBSCRIPTION:'projects/mock/subscriptions/play',
 PLAY_RECONCILE_SECRET:'mock-secret-for-test-only-1234567890',SUPABASE_URL:'https://mock.invalid',SUPABASE_ANON_KEY:'mock'
}));
let handler,relays=0,relayFails=false;
globalThis.Deno={env:{get:k=>env.get(k)},serve:h=>handler=h};
const key=await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await webcrypto.subtle.exportKey('jwk',key.publicKey);
globalThis.fetch=async (url,opts)=>{
 if(url==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[{...jwk,kid:'test',alg:'RS256'}]});
 assert.equal(url,'https://mock.invalid/functions/v1/studio-play-verify');
 assert.equal(opts.headers.Authorization,'Bearer '+env.get('PLAY_RECONCILE_SECRET'));
 assert.deepEqual(JSON.parse(opts.body),{action:'reconcile',purchaseToken:'mock-token'});
 relays++;return new Response(null,{status:relayFails?503:200});
};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function jwt(overrides={}){
 const now=Math.floor(Date.now()/1000),header=encode({alg:'RS256',kid:'test'});
 const payload=encode({iss:'https://accounts.google.com',aud:env.get('PLAY_RTDN_AUDIENCE'),email:env.get('PLAY_RTDN_PUSH_EMAIL'),email_verified:true,iat:now,exp:now+300,...overrides});
 const sig=await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,Buffer.from(header+'.'+payload));
 return header+'.'+payload+'.'+Buffer.from(sig).toString('base64url');
}
await import('../../supabase/functions/studio-play-rtdn/index.ts');
const event={packageName:'in.apanam.studio',subscriptionNotification:{purchaseToken:'mock-token'}};
const call=async (token,eventData=event,subscription=env.get('PLAY_RTDN_SUBSCRIPTION'))=>handler(new Request('https://mock.invalid',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({subscription,message:{data:encode(eventData)}})}));
assert.equal((await call(await jwt({email:'wrong@mock.invalid'}))).status,401);
assert.equal((await call(await jwt({aud:'https://wrong.invalid'}))).status,401);
assert.equal((await call(await jwt({exp:1}))).status,401);
const valid=await jwt();
assert.equal((await call(valid.slice(0,-5)+'AAAAA')).status,401);
assert.equal((await call(valid,event,'wrong')).status,403);
assert.equal((await call(valid,{...event,packageName:'wrong'})).status,204);
assert.equal((await call(valid,{...event,testNotification:{}})).status,204);
assert.equal(relays,0);
assert.equal((await call(valid)).status,204);assert.equal(relays,1);
relayFails=true;assert.equal((await call(valid)).status,503);
console.log('RTDN authentication, package isolation, test notification and retry checks passed.');
