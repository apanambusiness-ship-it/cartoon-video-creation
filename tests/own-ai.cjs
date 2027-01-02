const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../own-ai.js'),'utf8');
function setup({mismatch=false,limit=1,changedPrice=false,paidEnabled=true,rateLimited=false}={}){
 const ids=['mode','paidPanel','connect','disconnect','refreshModels','generate','prompt','privacyConsent','model','task','paidConsent','copy','clear','budget','accountStatus','rates','result','status','usage','localTopic','localResult','localStory','localAd','imageCatalog','imageModel','imageProvider','imagePrompt','imageConsent','imageGenerate','imagePreview','imageDownload','imageQuote','imageStatus','imageUsage','paidModeOption','paidAvailability','freeModelPanel','freeModel','refreshFree','freeModelStatus','sceneTools','sceneDrafts','sceneStatus','sendScenes','listenScenes','stopSpeech','pasteStory','convertStory','sampleStory','pasteStatus','sceneHeading','sceneTiming'];
 const elements=Object.fromEntries(ids.map(id=>[id,{value:'',checked:false,children:[],textContent:'',addEventListener(){},focus(){},scrollIntoView(){},removeAttribute(k){delete this[k]},replaceChildren(...n){this.children=n},append(...n){this.children.push(...n)},add(n){this.children.push(n)}}]));
 elements.freeModel.value='openrouter/free';elements.mode.value='free';elements.task.value='हिंदी कहानी';elements.budget.value='1';
 let endpointCount=0;
 const calls=[],storage=new Map([['apanam-own-ai-pkce-v1',JSON.stringify({state:'state',verifier:'test-verifier',created:Date.now()})]]);
 const sessionStorage={getItem:k=>storage.get(k),removeItem:k=>storage.delete(k),setItem:(k,v)=>storage.set(k,v)};
 const fetch=async(url,opt)=>{calls.push({url,opt,body:opt.body?JSON.parse(opt.body):null});
 if(rateLimited&&url.endsWith('/chat/completions'))return{ok:false,status:429};
 let data=url.endsWith('/images/models')?{data:[{id:'demo/image',name:'Image',architecture:{input_modalities:['text'],output_modalities:['image']}}]}:url.endsWith('/endpoints')?{id:'demo/image',endpoints:[{provider_slug:'demo',provider_name:'Demo',pricing:[{billable:'output_image',unit:'image',cost_usd:changedPrice&&++endpointCount>1?.06:.05}],input_modalities:[{type:'text'}],output_modalities:[{type:'image'}]},{provider_slug:'complex',pricing:[{billable:'output_image',unit:'token',cost_usd:.001}],input_modalities:[{type:'text'}],output_modalities:[{type:'image'}]}]}:url.endsWith('/images')?{data:[{media_type:'image/png',b64_json:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip2kAAAAASUVORK5CYII='}],usage:{cost:.05}}:url.endsWith('auth/keys')?{key:'sk-or-v1-fake-test'}:url.endsWith('/models')?{data:[{id:'demo/text',name:'Demo',architecture:{input_modalities:['text'],output_modalities:['text']},pricing:{prompt:'0.000001',completion:'0.000002'}},{id:'demo/free:free',architecture:{input_modalities:['text'],output_modalities:['text']},pricing:{prompt:'0',completion:'0'}}]}:url.endsWith('/key')?{data:{limit,limit_remaining:.5}}:{model:'demo/text',choices:[{message:{content:'Test reply'}}],usage:{cost:0}};return{ok:true,json:async()=>data};};
 const ctx={document:{getElementById:id=>elements[id],createElement:()=>({textContent:'',append(){},setAttribute(){}}),createTextNode:s=>s},window:{addEventListener(){}},sessionStorage,location:{search:'?code=test&state='+(mismatch?'incorrect':'state'),pathname:'/own-ai.html',origin:'https://example.test',protocol:'https:'},history:{replaceState(){}},fetch,URL,URLSearchParams,TextEncoder,crypto:webcrypto,btoa,atob,Blob,Option:function(text,value){this.text=text;this.value=value},navigator:{clipboard:{writeText:async()=>{}}}};
 vm.runInNewContext(paidEnabled?source.replace('const PAID_LIVE=false','const PAID_LIVE=true'):source,ctx);
 return {elements,calls,storage};
}
(async()=>{
 let {elements:e,calls,storage}=setup();await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,1);assert.equal(storage.size,0);
 e.pasteStory.value='सीन 1: सुबह\nछोटू चला।\n\nScene 2 – दोस्त\nझटपट मिला।';
 e.convertStory.onclick();assert.equal(calls.length,1,'local conversion never calls API');assert.equal(e.sceneDrafts.children.length,2);assert.match(e.pasteStatus.textContent,/2 सीन/);assert.match(e.sceneTiming.textContent,/16 सेकंड/);
 e.pasteStory.value='पहला पैराग्राफ।\n\nदूसरा पैराग्राफ।';e.convertStory.onclick();assert.equal(e.sceneDrafts.children.length,2);
 e.pasteStory.value='सीन 1: खाली';e.convertStory.onclick();assert.equal(e.sceneDrafts.children.length,2,'invalid conversion preserves drafts');
 e.pasteStory.value='सीन 1: लंबा\n'+'अ'.repeat(230);e.convertStory.onclick();assert.match(e.sceneStatus.textContent,/सीमा/);
 e.pasteStory.value='';e.sampleStory.onclick();assert.match(e.pasteStory.value,/सीन 3/);assert.equal(calls.length,1);
 assert.equal(calls[0].body.code_challenge_method,'S256');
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
 let live=setup({paidEnabled:false});await new Promise(r=>setImmediate(r));let l=live.elements;assert.equal(l.paidModeOption.disabled,true);assert.equal(l.imageGenerate.disabled,true);l.mode.value='paid';l.prompt.value='hello';l.privacyConsent.checked=true;l.paidConsent.checked=true;await l.generate.onclick();await l.refreshModels.onclick();await l.imageCatalog.onclick();await l.imageGenerate.onclick();assert.equal(live.calls.length,1,'production paid mode must not call provider');l.mode.value='free';await l.generate.onclick();assert.equal(live.calls.length,2);assert.equal(live.calls[1].body.model,'openrouter/free');
 await l.refreshFree.onclick();assert.equal(l.freeModel.children.length,2,'only verified zero-price free entry offered');
 l.freeModel.value='demo/text';l.privacyConsent.checked=true;await l.generate.onclick();assert.equal(live.calls.length,3,'tampered paid selection rejected');
 l.freeModel.value='demo/free:free';await l.generate.onclick();assert.equal(live.calls.length,4);assert.equal(live.calls[3].body.model,'demo/free:free');assert.equal(live.calls[3].body.provider.max_price.completion,0);
 let limited=setup({paidEnabled:false,rateLimited:true});await new Promise(r=>setImmediate(r));limited.elements.prompt.value='hello';limited.elements.privacyConsent.checked=true;await limited.elements.generate.onclick();assert.equal(limited.calls.length,2,'429 must not retry');assert.match(limited.elements.status.textContent,/rate limit/);assert.equal(limited.elements.privacyConsent.checked,false);
 console.log('PASS: production paid-mode gate, free inference mock, verified free model selection.');
 console.log('PASS: image catalog, fixed price filtering, explicit consent, pinned provider only, preview/download, changed quote rejection.');
 console.log('PASS: OAuth state, local tools, free-only payload, consent, paid ceiling, disconnect, unlimited key rejection.');
})().catch(e=>{console.error(e);process.exitCode=1});
// Browser-independent local billing preview: mock only DOM. No fetch, account,
// storage or provider objects are supplied; any accidental access fails.
(()=>{
 const values={demoKind:'poster',demoUnits:'1',demoCost:'2.00',demoMargin:'30'};
 const ids=['demoKind','demoUnits','demoCost','demoMargin','demoReserve','demoSuccess','demoFailure','demoUnknown','demoReset','demoProvider','demoQuote','demoGross','demoAvailable','demoHeld','demoSpent','demoStatus','demoLedger'];
 const elements=Object.fromEntries(ids.map(id=>[id,{value:values[id]||'',textContent:'',disabled:false,children:[],events:{},addEventListener(k,fn){this.events[k]=fn},prepend(n){this.children.unshift(n)},replaceChildren(){this.children=[]},get lastElementChild(){return {remove:()=>this.children.pop()}}}]));
 const e=elements,click=id=>e[id].events.click(),change=(id,v)=>{e[id].value=v;e[id].events.input()};
 const script=fs.readFileSync(require('node:path').join(__dirname,'../own-ai-planner.js'),'utf8');
 vm.runInNewContext(script,{document:{getElementById:id=>e[id],createElement:()=>({textContent:''})}});
 assert.equal(e.demoQuote.textContent,'₹2.86');
 click('demoReserve');click('demoReserve');
 assert.equal(e.demoHeld.textContent,'₹2.86');assert.equal(e.demoAvailable.textContent,'₹97.14');
 click('demoUnknown');click('demoUnknown');click('demoReserve');
 assert.equal(e.demoHeld.textContent,'₹2.86');assert.equal(e.demoReserve.disabled,true);
 click('demoFailure');click('demoFailure');
 assert.equal(e.demoAvailable.textContent,'₹100.00');assert.equal(e.demoSpent.textContent,'₹0.00');
 change('demoKind','video');change('demoUnits','3');change('demoCost','0.01');
 assert.equal(e.demoQuote.textContent,'₹0.05');
 click('demoReserve');click('demoSuccess');click('demoSuccess');
 assert.equal(e.demoSpent.textContent,'₹0.05');assert.equal(e.demoAvailable.textContent,'₹99.95');
 change('demoCost','5000');assert.equal(e.demoReserve.disabled,true);
 for(const [id,bad] of [['demoUnits','61'],['demoKind','__proto__'],['demoCost','0.001'],['demoMargin','76']]){
   click('demoReset');change(id,bad);assert.equal(e.demoQuote.textContent,'—');assert.equal(e.demoReserve.disabled,true);click('demoReserve');assert.equal(e.demoHeld.textContent,'₹0.00');
 }
 click('demoReset');assert.equal(e.demoQuote.textContent,'₹2.86');assert.equal(e.demoAvailable.textContent,'₹100.00');assert.equal(e.demoLedger.children.length,1);
 for(let i=0;i<35;i++){click('demoReserve');click('demoFailure')}
 assert.equal(e.demoLedger.children.length,30,'bounded demo history');
 console.log('PASS: local-only quote rounding, reserve, duplicate protection, unknown outcome, failure release, success charge, reset and bounded history.');
})();
