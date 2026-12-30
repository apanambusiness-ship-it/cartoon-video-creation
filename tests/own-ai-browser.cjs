const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const origin='https://apanam-test.example';
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  for(const viewport of [{width:412,height:850},{width:1200,height:800}]){
   const context=await browser.newContext({viewport,serviceWorkers:'block'});const requests=[],errors=[];
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===origin){
      const file=u.pathname==='/own-ai.html'?'own-ai.html':u.pathname==='/own-ai.js'?'own-ai.js':null;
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
    if(u.pathname==='/api/v1/chat/completions')return route.fulfill({status:200,headers,body:JSON.stringify({model:'mock:free',choices:[{message:{content:'नमस्ते, यह परीक्षण उत्तर है।'}}],usage:{cost:0}})});
    return route.fulfill({status:400,headers,body:'{}'});
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/own-ai.html');await page.locator('#localTopic').fill('गाँव');await page.locator('#localStory').click();assert.match(await page.locator('#localResult').innerText(),/गाँव/);assert.equal(requests.length,0);
   assert.equal(await page.locator('#generate').isDisabled(),true);assert.equal(await page.locator('#imageGenerate').isDisabled(),true);
   await page.locator('#connect').click();await page.locator('#accountStatus').filter({hasText:'आपका OpenRouter अकाउंट कनेक्ट है'}).waitFor({timeout:15000});
   assert.equal(requests.length,1);assert.equal(requests[0].body.code,'mock-code');assert.equal(requests[0].body.code_challenge_method,'S256');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('apanam-own-ai-pkce-v1')),null);
   assert.equal(await page.locator('#paidModeOption').isDisabled(),true);assert.equal(await page.locator('#imageCatalog').isDisabled(),true);
   await page.locator('#prompt').fill('कहानी');assert.equal(await page.locator('#generate').isDisabled(),true);await page.locator('#privacyConsent').check();await page.locator('#generate').click();await page.waitForFunction(()=>document.getElementById('result')?.textContent.includes('परीक्षण उत्तर'));
   assert.equal(requests.length,2);assert.equal(requests[1].body.model,'openrouter/free');assert.equal(requests[1].body.provider.max_price.prompt,0);assert.equal(requests[1].body.provider.allow_fallbacks,false);assert.equal(requests[1].auth,'Bearer sk-or-v1-mock-user');assert.match(await page.locator('#usage').innerText(),/\$0\.00000000/);
   assert.equal(await page.locator('#privacyConsent').isChecked(),false);
   await page.locator('#disconnect').click();assert.equal(await page.locator('#generate').isDisabled(),true);assert.equal(await page.locator('#prompt').inputValue(),'');
   assert.equal(await page.evaluate(()=>localStorage.length),0);assert.equal(await page.evaluate(()=>sessionStorage.length),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.deepEqual(errors,[]);await context.close();
   console.log('PASS: real Chromium mock OAuth/free-only beta, '+viewport.width+'px');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});