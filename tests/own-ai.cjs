const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../own-ai.js'),'utf8');
function setup({mismatch=false,limit=1,changedPrice=false}={}){
 const ids=['mode','paidPanel','connect','disconnect','refreshModels','generate','prompt','privacyConsent','model','task','paidConsent','copy','clear','budget','accountStatus','rates','result','status','usage','localTopic','localResult','localStory','localAd','imageCatalog','imageModel','imageProvider','imagePrompt','imageConsent','imageGenerate','imagePreview','imageDownload','imageQuote','imageStatus','imageUsage'];
 const elements=Object.fromEntries(ids.map(id=>[id,{value:'',checked:false,children:[],textContent:'',addEventListener(){},removeAttribute(k){delete this[k]},replaceChildren(...n){this.children=n},add(n){this.children.push(n)}}]));
 elements.mode.value='free';elements.task.value='हिंदी कहानी';elements.budget.value='1';
 let endpointCount=0;
 const calls=[],storage=new Map([['apanam-own-ai-pkce-v1',JSON.stringify({state:'state',verifier:'test-verifier',created:Date.now()})]]);
 const sessionStorage={getItem:k=>storage.get(k),removeItem:k=>storage.delete(k),setItem:(k,v)=>storage.set(k,v)};
 const fetch=async(url,opt)=>{calls.push({url,opt,body:opt.body?JSON.parse(opt.body):null});
 let data=url.endsWith('/images/models')?{data:[{id:'demo/image',name:'Image',architecture:{input_modalities:['text'],output_modalities:['image']}}]}:url.endsWith('/endpoints')?{id:'demo/image',endpoints:[{provider_slug:'demo',provider_name:'Demo',pricing:[{billable:'output_image',unit:'image',cost_usd:changedPrice&&++endpointCount>1?.06:.05}],input_modalities:[{type:'text'}],output_modalities:[{type:'image'}]},{provider_slug:'complex',pricing:[{billable:'output_image',unit:'token',cost_usd:.001}],input_modalities:[{type:'text'}],output_modalities:[{type:'image'}]}]}:url.endsWith('/images')?{data:[{media_type:'image/png',b64_json:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip2kAAAAASUVORK5CYII='}],usage:{cost:.05}}:url.endsWith('auth/keys')?{key:'sk-or-v1-fake-test'}:url.endsWith('/models')?{data:[{id:'demo/text',name:'Demo',architecture:{input_modalities:['text'],output_modalities:['text']},pricing:{prompt:'0.000001',completion:'0.000002'}},{id:'demo/free:free',architecture:{input_modalities:['text'],output_modalities:['text']},pricing:{prompt:'0',completion:'0'}}]}:url.endsWith('/key')?{data:{limit,limit_remaining:.5}}:{model:'demo/text',choices:[{message:{content:'Test reply'}}],usage:{cost:0}};return{ok:true,json:async()=>data};};
 const ctx={document:{getElementById:id=>elements[id]},window:{addEventListener(){}},sessionStorage,location:{search:'?code=test&state='+(mismatch?'incorrect':'state'),pathname:'/own-ai.html',origin:'https://example.test',protocol:'https:'},history:{replaceState(){}},fetch,URL,URLSearchParams,TextEncoder,crypto:webcrypto,btoa,atob,Blob,Option:function(text,value){this.text=text;this.value=value},navigator:{clipboard:{writeText:async()=>{}}}};
 vm.runInNewContext(source,ctx);
 return {elements,calls,storage};
}
(async()=>{
 let {elements:e,calls,storage}=setup();await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,1);assert.equal(storage.size,0);assert.equal(calls[0].body.code_challenge_method,'S256');
 e.localTopic.value='farm';e.localStory.onclick();assert.match(e.localResult.textContent,/farm/);assert.equal(calls.length,1);
 e.prompt.value='write';await e.generate.onclick();assert.equal(calls.length,1,'no consent, no generation');
 e.privacyConsent.checked=true;await e.generate.onclick();assert.equal(calls.length,2);
 assert.equal(calls[1].body.model,'openrouter/free');assert.equal(calls[1].body.provider.allow_fallbacks,false);assert.equal(calls[1].body.provider.max_price.prompt,0);assert.equal(calls[1].body.max_tokens,512);assert.equal(e.privacyConsent.checked,false);
 e.mode.value='paid';await e.refreshModels.onclick();e.model.value='demo/text';e.model.onchange();e.privacyConsent.checked=true;await e.generate.onclick();assert.equal(calls.length,3,'no paid consent, no generation');
 e.paidConsent.checked=true;await e.generate.onclick();assert.equal(calls.length,5);assert.match(calls[3].url,/\/key$/);assert.equal(calls[4].body.model,'demo/text');assert.equal(calls[4].body.provider.max_price.prompt,1);assert.equal(calls[4].body.provider.max_price.completion,2);assert.equal(e.paidConsent.checked,false);
 e.disconnect.onclick();e.prompt.value='hello';e.privacyConsent.checked=true;await e.generate.onclick();assert.equal(calls.length,5);
 let bad=setup({mismatch:true});await new Promise(r=>setImmediate(r));assert.equal(bad.calls.length,0,'invalid OAuth state must not exchange code');
 let unlimited=setup({limit:null});await new Promise(r=>setImmediate(r));let u=unlimited.elements;u.mode.value='paid';await u.refreshModels.onclick();u.model.value='demo/text';u.prompt.value='hello';u.privacyConsent.checked=true;u.paidConsent.checked=true;await u.generate.onclick();assert.equal(unlimited.calls.length,3,'unlimited key must not generate');
 let image=setup();await new Promise(r=>setImmediate(r));let i=image.elements;
 await i.imageCatalog.onclick();i.imageModel.value='demo/image';await i.imageModel.onchange();assert.equal(i.imageProvider.children.length,2,'complex pricing excluded');
 i.imageProvider.value='demo';i.imageProvider.onchange();i.imagePrompt.value='cartoon village';await i.imageGenerate.onclick();assert.equal(image.calls.length,3,'no image consent, no request');
 i.imageConsent.checked=true;await i.imageGenerate.onclick();assert.equal(image.calls.length,6);assert.equal(image.calls[5].body.n,1);assert.deepEqual(image.calls[5].body.provider,{only:['demo'],allow_fallbacks:false});assert.equal(i.imagePreview.hidden,false);assert.equal(i.imageDownload.hidden,false);assert.equal(i.imageConsent.checked,false);
 i.disconnect.onclick();assert.equal(i.imagePreview.hidden,true);
 let changed=setup({changedPrice:true});await new Promise(r=>setImmediate(r));let q=changed.elements;
 await q.imageCatalog.onclick();q.imageModel.value='demo/image';await q.imageModel.onchange();q.imageProvider.value='demo';q.imageProvider.onchange();q.imagePrompt.value='picture';q.imageConsent.checked=true;await q.imageGenerate.onclick();
 assert.equal(changed.calls.length,4,'changed quote must not reach key or generation');assert.equal(changed.calls.some(c=>c.url.endsWith('/images')&&c.opt.method==='POST'),false);
 console.log('PASS: image catalog, fixed price filtering, explicit consent, pinned provider only, preview/download, changed quote rejection.');
 console.log('PASS: OAuth state, local tools, free-only payload, consent, paid ceiling, disconnect, unlimited key rejection.');
})().catch(e=>{console.error(e);process.exitCode=1});