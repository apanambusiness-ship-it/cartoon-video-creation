const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const origin='https://apanam-test.example';
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  for(const viewport of [{width:320,height:700},{width:412,height:850},{width:1200,height:800}]){
   const context=await browser.newContext({viewport,serviceWorkers:'block'});const requests=[],errors=[];
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===origin){
      const file=u.pathname==='/own-ai.html'?'own-ai.html':u.pathname==='/own-ai.js'?'own-ai.js':u.pathname==='/own-ai-planner.js'?'own-ai-planner.js':null;
      if(u.pathname==='/cartoon-video.html')return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><style>[hidden]{display:none!important}.collapsed>:not(h2){display:none}</style><section class="controls"><h1>Mock Cartoon Video</h1><section class="video-tool-panel collapsed"><h2 aria-expanded="false">Text से हिंदी आवाज़</h2><button id="makeTextAudio" onclick="window.audioStarted=true">Audio</button></section></section><script src="/video-simple-workspace.js"></script><script src="/own-ai-video-import.js"></script>'});
      if(u.pathname==='/video-simple-workspace.js')return route.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'video-simple-workspace.js'))});
      if(u.pathname==='/own-ai-video-import.js')return route.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'own-ai-video-import.js'))});
      if(file)return route.fulfill({status:200,contentType:file.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,file))});
      return route.fulfill({status:404,body:'not found'});
    }
    if(u.origin!=='https://openrouter.ai')return route.abort();
    if(u.pathname==='/auth'){
      assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(u.searchParams.get('limit'),'0.01');
      const cb=new URL(u.searchParams.get('callback_url'));assert.equal(cb.origin,origin);cb.searchParams.set('code','mock-code');cb.searchParams.set('state',u.searchParams.get('state'));return route.fulfill({status:200,contentType:'text/html',body:'<script>location.replace('+JSON.stringify(cb.href)+')</script>'});
    }
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'content-type, authorization, accept','content-type':'application/json'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    requests.push({path:u.pathname,body:req.postDataJSON(),auth:req.headers().authorization});
    if(u.pathname==='/api/v1/auth/keys')return route.fulfill({status:200,headers,body:JSON.stringify({key:'sk-or-v1-mock-user'})});
    if(u.pathname==='/api/v1/models')return route.fulfill({status:200,headers,body:JSON.stringify({data:[
      {id:'mock/zero:free',name:'Free',pricing:{prompt:'0',completion:'0',request:'0'},architecture:{input_modalities:['text'],output_modalities:['text']}},
      {id:'mock/paid',pricing:{prompt:'0',completion:'0'},architecture:{input_modalities:['text'],output_modalities:['text']}},
      {id:'mock/nonzero:free',pricing:{prompt:'0',completion:'0',request:'1'},architecture:{input_modalities:['text'],output_modalities:['text']}}
      ]})});
    if(u.pathname==='/api/v1/chat/completions'&&req.postDataJSON().model==='mock/zero:free')return route.fulfill({status:200,headers,body:JSON.stringify({model:'mock/zero:free',choices:[{message:{content:'### **सीन 1: पहला**\nनमस्ते <img src=x onerror=alert(1)>\n### **सीन 2: दूसरा**\nधन्यवाद'}}],usage:{cost:0}})});
    if(u.pathname==='/api/v1/chat/completions')return route.fulfill({status:200,headers,body:JSON.stringify({model:'mock:free',choices:[{message:{content:'नमस्ते, यह परीक्षण उत्तर है।'}}],usage:{cost:0}})});
    return route.fulfill({status:400,headers,body:'{}'});
   });
   await context.addInitScript(()=>{window.APANAM_CARTOON_PROJECT={append(scenes,clips){window.mockAppended={scenes,clips};return true;}}});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/own-ai.html');
   await page.locator('#aiLaunchDashboard').waitFor();
   assert.equal(await page.locator('#aiLaunchDashboard a').count(),4);
   assert.equal(await page.locator('#demoQuote').innerText(),'₹2.86');
   assert.equal(await page.locator('#demoGross').innerText(),'₹0.86');
   await page.locator('#demoReserve').click();
   assert.equal(await page.locator('#demoAvailable').innerText(),'₹97.14');
   assert.equal(await page.locator('#demoHeld').innerText(),'₹2.86');
   assert.equal(await page.locator('#demoReserve').isDisabled(),true);
   assert.equal(await page.locator('#demoCost').isDisabled(),true);
   await page.locator('#demoUnknown').click();
   assert.match(await page.locator('#demoStatus').innerText(),/स्थिति अज्ञात/);
   assert.equal(await page.locator('#demoHeld').innerText(),'₹2.86');
   assert.equal(await page.locator('#demoUnknown').isDisabled(),true);
   await page.locator('#demoFailure').click();
   assert.equal(await page.locator('#demoHeld').innerText(),'₹0.00');
   assert.equal(await page.locator('#demoAvailable').innerText(),'₹100.00');
   assert.equal(await page.locator('#demoSpent').innerText(),'₹0.00');
   await page.locator('#demoKind').selectOption('video');
   await page.locator('#demoUnits').fill('3');
   await page.locator('#demoCost').fill('0.01');
   await page.locator('#demoMargin').fill('30');
   assert.equal(await page.locator('#demoQuote').innerText(),'₹0.05');
   await page.locator('#demoReserve').click();
   await page.locator('#demoSuccess').click();
   assert.equal(await page.locator('#demoAvailable').innerText(),'₹99.95');
   assert.equal(await page.locator('#demoSpent').innerText(),'₹0.05');
   assert.equal(await page.locator('#demoSuccess').isDisabled(),true);
   await page.locator('#demoCost').fill('5000');
   assert.equal(await page.locator('#demoReserve').isDisabled(),true,'insufficient sample credit');
   await page.locator('#demoUnits').fill('61');
   assert.equal(await page.locator('#demoQuote').innerText(),'—');
   await page.locator('#demoUnits').fill('1.5');
   assert.equal(await page.locator('#demoReserve').isDisabled(),true);
   await page.locator('#demoUnits').fill('1');
   await page.locator('#demoCost').fill('2.001');
   assert.equal(await page.locator('#demoQuote').innerText(),'—');
   await page.locator('#demoReset').click();
   assert.equal(await page.locator('#demoSpent').innerText(),'₹0.00');
   assert.equal(await page.locator('#demoAvailable').innerText(),'₹100.00');
   assert.equal(await page.locator('#demoLedger li').count(),1);
   assert.equal(await page.evaluate(()=>sessionStorage.length+localStorage.length),0,'local demo does not persist anything');
   assert.equal(requests.length,0,'demo cannot send provider requests');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'dashboard fits viewport');
   await page.locator('#aiLaunchDashboard a[href="#pasteStoryHeading"]').click();
   await page.locator('#localTopic').fill('गाँव');await page.locator('#localStory').click();assert.match(await page.locator('#localResult').innerText(),/गाँव/);assert.equal(requests.length,0);
   assert.equal(await page.locator('#generate').isDisabled(),true);assert.equal(await page.locator('#imageGenerate').isDisabled(),true);
   await page.locator('#sampleStory').click();await page.locator('#convertStory').click();
   await page.locator('#sceneTools').waitFor({state:'visible'});
   assert.equal(await page.locator('#sceneDrafts .scene-draft').count(),3);
   assert.equal(requests.length,0,'local story requires no account or requests');
   await page.locator('#pasteStory').fill('पहला पैराग्राफ।\n\nदूसरा पैराग्राफ।');
   await page.locator('#convertStory').click();assert.equal(await page.locator('#sceneDrafts .scene-draft').count(),2);
   await page.locator('#pasteStory').fill('सीन 1: केवल शीर्षक');await page.locator('#convertStory').click();
   assert.equal(await page.locator('#sceneDrafts .scene-draft').count(),2,'invalid input preserves previous drafts');
   await page.locator('#sceneDrafts textarea').first().fill('स्थानीय संवाद');
   await page.getByLabel('सीन 1 दृश्य',{exact:true}).selectOption('park');
   await page.getByLabel('सीन 1 पात्र',{exact:true}).selectOption('cat');
   await page.getByLabel('सीन 1 गति',{exact:true}).selectOption('still');
   await page.getByLabel('सीन 1 अवधि (सेकंड)',{exact:true}).selectOption('12');
   assert.match(await page.locator('#sceneTiming').innerText(),/20 सेकंड/);

   assert.match(await page.locator('#sceneDrafts .muted').first().innerText(),/220/);
   await page.locator('#sendScenes').click();await page.waitForURL(origin+'/cartoon-video.html');
   await page.getByRole('button',{name:'वीडियो में सीन जोड़ें'}).click();
   assert.equal(await page.evaluate(()=>window.mockAppended.scenes[0].caption),'स्थानीय संवाद');
   assert.deepEqual(await page.evaluate(()=>{const {sceneSetting,characterType,motion,duration}=window.mockAppended.scenes[0];return{sceneSetting,characterType,motion,duration};}),{sceneSetting:'park',characterType:'cat',motion:'still',duration:12});
   assert.equal(requests.length,0);
   await page.goto(origin+'/own-ai.html');

   await page.locator('#connect').click();await page.locator('#accountStatus').filter({hasText:'आपका OpenRouter अकाउंट कनेक्ट है'}).waitFor({timeout:15000});
   assert.equal(requests.length,1);assert.equal(requests[0].body.code,'mock-code');assert.equal(requests[0].body.code_challenge_method,'S256');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('apanam-own-ai-pkce-v1')),null);
   assert.equal(await page.locator('#paidModeOption').isDisabled(),true);assert.equal(await page.locator('#imageCatalog').isDisabled(),true);
   await page.locator('#prompt').fill('कहानी');assert.equal(await page.locator('#generate').isDisabled(),true);await page.locator('#privacyConsent').check();await page.locator('#generate').click();await page.waitForFunction(()=>document.getElementById('result')?.textContent.includes('परीक्षण उत्तर'));
   assert.equal(requests.length,2);assert.equal(requests[1].body.model,'openrouter/free');assert.equal(requests[1].body.provider.max_price.prompt,0);assert.equal(requests[1].body.provider.allow_fallbacks,false);assert.equal(requests[1].auth,'Bearer sk-or-v1-mock-user');assert.match(await page.locator('#usage').innerText(),/\$0\.00000000/);
   assert.equal(await page.locator('#privacyConsent').isChecked(),false);
   await page.locator('#disconnect').click();assert.equal(await page.locator('#generate').isDisabled(),true);assert.equal(await page.locator('#prompt').inputValue(),'');
   assert.equal(await page.evaluate(()=>localStorage.length),0);assert.equal(await page.evaluate(()=>sessionStorage.length),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.deepEqual(errors,[]);
   await page.locator('#connect').click();await page.locator('#accountStatus').filter({hasText:'आपका OpenRouter अकाउंट कनेक्ट है'}).waitFor({timeout:15000});
   await page.locator('#refreshFree').click();await page.locator('#freeModel option[value="mock/zero:free"]').waitFor({state:'attached'});
   assert.equal(await page.locator('#freeModel option').count(),2);
   await page.locator('#freeModel').selectOption('mock/zero:free');await page.locator('#task').selectOption({label:'कार्टून वीडियो स्क्रिप्ट और सीन'});
   await page.locator('#prompt').fill('जंगल की कहानी');await page.locator('#privacyConsent').check();await page.locator('#generate').click();
   await page.locator('#sceneTools').waitFor({state:'visible'});
   assert.equal(await page.locator('#sceneDrafts .scene-draft').count(),2);
   assert.equal(await page.locator('#result h3').count(),2);
   assert.equal(await page.locator('#result img').count(),0,'model output cannot inject HTML');
   const last=requests.at(-1);assert.equal(last.body.model,'mock/zero:free');assert.equal(last.body.provider.max_price.request,0);assert.equal(last.body.provider.allow_fallbacks,false);
   await page.locator('#sceneDrafts textarea').first().fill('संपादित कैप्शन');
   await page.locator('#sendScenes').click();await page.waitForURL(origin+'/cartoon-video.html');await page.locator('#ownAiImport').waitFor();
   assert.equal(await page.evaluate(()=>window.mockAppended),undefined,'no automatic append');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('apanam-own-ai-scenes-v1').includes('sk-or-')),false);
   await page.getByRole('button',{name:'वीडियो में सीन जोड़ें'}).click();
   assert.equal(await page.evaluate(()=>window.mockAppended.scenes[0].caption),'संपादित कैप्शन');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('apanam-own-ai-scenes-v1')),null);
   assert.equal(await page.locator('#makeTextAudio').isVisible(),false,'voice workspace starts hidden');
   await page.getByRole('button',{name:'मुफ्त हिंदी ऑडियो टूल पर जाएँ'}).click();
   assert.equal(await page.locator('#video-workspace-voice').isVisible(),true);
   assert.equal(await page.locator('#makeTextAudio').isVisible(),true,'jump opens hidden workspace and collapsed panel');
   assert.equal(await page.locator('#makeTextAudio').evaluate(el=>document.activeElement===el),true);
   assert.equal(await page.evaluate(()=>window.audioStarted),undefined,'navigation does not start audio or replace it automatically');
   await page.evaluate(()=>sessionStorage.setItem('apanam-own-ai-scenes-v1',JSON.stringify({version:1,created:Date.now(),scenes:[{title:'पुराना',caption:'पुराना प्रारूप'},{title:'अमान्य सेटिंग',caption:'सुरक्षित डिफॉल्ट',sceneSetting:'invalid',characterType:'bogus',motion:'unknown',duration:99}]})));
   await page.reload();await page.getByRole('button',{name:'वीडियो में सीन जोड़ें'}).click();
   const imported=await page.evaluate(()=>window.mockAppended.scenes.map(({sceneSetting,characterType,motion,duration})=>({sceneSetting,characterType,motion,duration})));
   assert.deepEqual(imported,[{sceneSetting:'plain',characterType:'person',motion:'bounce',duration:8},{sceneSetting:'plain',characterType:'person',motion:'slide',duration:15}]);

   assert.deepEqual(errors,[]);await context.close();
   console.log('PASS: real Chromium mock OAuth/free-only beta, '+viewport.width+'px');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});