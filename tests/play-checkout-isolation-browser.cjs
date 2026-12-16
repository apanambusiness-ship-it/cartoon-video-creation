const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined});
 try{
  const page=await browser.newPage({userAgent:'Mozilla/5.0 APANAMPlayAndroid/1',viewport:{width:390,height:800}});
  const pageErrors=[];page.on('pageerror',err=>pageErrors.push(err.message));
  const fixture='<main class="admin-main"><form id="memberLogin"></form><div id="stage"></div><button id="download">Export</button><button id="saveProject">Save</button></main>';
  await page.route('https://studio.test/**',r=>r.fulfill({contentType:'text/html',body:fixture}));
  await page.goto('https://studio.test/membership.html');
  await page.evaluate(()=>{
   window.calls=[];window.qa={uid:'owner',active:true,saved:0,exported:0};
   const api={
    authReady:Promise.resolve(),user:()=>qa.uid?{id:qa.uid}:null,
    paymentRequest:async(action)=>{calls.push('payment:'+action);throw Error('unexpected web checkout API');},
    aiPaymentRequest:async(action)=>{calls.push('ai:'+action);throw Error('unexpected web checkout API');},
    aiAccount:async()=>({balances:[{environment:'production',available_paise:12345,held_paise:200}],jobs:[{kind:'audio',environment:'production',state:'completed',charge_paise:100}],ledger:[]}),
    subscriptionRequest:async(action)=>{calls.push('subscription:'+action);return {enabled:true,configured:true,environment:'production',subscriptions:[{id:'legacy',environment:'production',status:'ACTIVE',first_charge_at:new Date().toISOString()}]};},
    memberAccess:async()=>({active:qa.active,expires_at:new Date(Date.now()+86400000).toISOString()}),isAdmin:async()=>false
   };
   window.APANAM_CLOUD=api;
   window.Cashfree=()=>{calls.push('cashfree-sdk');throw Error('external checkout must not open');};
   document.getElementById('download').onclick=()=>qa.exported++;
   document.getElementById('saveProject').onclick=()=>qa.saved++;
  });
  for(const name of ['studio-payments-ui.js','ai-balance-ui.js','studio-subscriptions-ui.js','membership-export-access.js'])await page.addScriptTag({path:path.resolve(name)});
  await page.waitForFunction(()=>document.querySelector('#studioAiBalance [data-balance]')?.textContent.includes('₹123.45'));
  assert.equal(await page.locator('#studioPaymentForm').count(),0);
  assert.equal(await page.locator('#studioAiBalance form').count(),0);
  assert.equal(await page.locator('#studioAiBalance [data-jobs]').innerText(),'audio · completed · ₹1.00');
  await page.waitForFunction(()=>document.querySelector('#autoPayMandates')?.textContent.includes('ACTIVE'));
  assert(await page.getByRole('button',{name:'AutoPay बंद करें'}).isVisible(),'existing mandate cancellation remains available');
  await page.evaluate(()=>document.querySelector('#studioAutoPay form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  assert.deepEqual(await page.evaluate(()=>calls),['subscription:status'],'Play channel does not create new web payment, AI payment, or mandate');
  await page.locator('#saveProject').click();
  await page.locator('#download').click();
  await page.waitForFunction(()=>qa.exported===1);
  await page.evaluate(()=>{qa.uid='expired';qa.active=false;document.dispatchEvent(new Event('apanam-cloud-session'));});
  await page.locator('#download').click();
  await page.waitForFunction(()=>document.querySelector('#studioMembershipRequired').open);
  let message=await page.locator('#studioMembershipRequired').innerText();assert(!/₹10|₹100|Cashfree/.test(message));
  assert.equal(await page.evaluate(()=>qa.saved),1);
  assert.equal(await page.evaluate(()=>qa.exported),1,'existing membership check is preserved');
  // Verify the shared cloud wrapper rejects creation independently, even without an account.
  await page.evaluate(()=>{window.APANAM_CLOUD_CONFIG={url:'https://never-called.invalid',key:'fixture'};});
  await page.addScriptTag({path:path.resolve('studio-cloud.js')});
  assert.deepEqual(await page.evaluate(async()=>{
   return await Promise.all(['paymentRequest','aiPaymentRequest','subscriptionRequest'].map(async name=>{
    try{await window.APANAM_CLOUD[name]('create',{});return false;}catch(e){return e.message.includes('नई खरीद उपलब्ध नहीं');}
   }));
  }),[true,true,true]);
  // Verify actual membership HTML replaces its initial web-only sales copy before app scripts run.
  const html=fs.readFileSync(path.resolve('membership.html'),'utf8').replace(/<script src="[^"]+"><\/script>/g,'');
  await page.setContent(html);
  assert(!/₹10|₹100|Cashfree/.test(await page.locator('#studioPlanNotice').innerText()));
  assert(!/₹10|₹100|Cashfree/.test(await page.locator('#studioMemberPlans .plans').innerText()));
  assert(!/₹10|₹100|Cashfree/.test(await page.locator('.member-intro').innerText()));
  await page.addScriptTag({path:path.resolve('studio-business-ui.js')});
  await page.waitForFunction(()=>document.getElementById('studioBusinessMember')!==null);
  assert.equal(await page.locator('#studioRegistrationLink').isVisible(),false);
  assert(!/₹10|₹100|Cashfree/.test(await page.locator('#studioMemberPlans .plans').innerText()));
  assert.deepEqual(pageErrors,[],'all app-channel code runs without asynchronous errors');
  await page.close();
  console.log('PASS: Play channel blocks new Cashfree checkout/AI top-up/AutoPay, retains old account balance, mandate controls and export rules; initial purchase prompts removed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
