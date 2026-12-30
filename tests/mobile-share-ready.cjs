const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const mobile of [true,false]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1200,height:800},acceptDownloads:true});
   await context.route('http://studio.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><header><div class="actions"></div></header><canvas id="screen"></canvas><button id="export">Export</button>'}));
   await context.addInitScript(()=>{
    window.shareSupported=true;window.shareCalls=[];window.testSignature='initial';
    window.APANAM_VIDEO_EXPORT_SIGNATURE=()=>window.testSignature;
    Object.defineProperty(navigator,'canShare',{value:d=>window.shareSupported&&d.files?.[0]?.size>0,configurable:true});
    Object.defineProperty(navigator,'share',{value:async d=>{window.shareCalls.push({name:d.files[0].name,type:d.files[0].type,size:d.files[0].size,text:d.text});if(window.cancelShare)throw new DOMException('Cancelled','AbortError');},configurable:true});
   });
   const page=await context.newPage();await page.goto('http://studio.test/');await page.addScriptTag({content:fs.readFileSync('social-share.js','utf8')});
   await page.locator('#apanamSocialShare').click();
   assert(await page.locator('#socialShareVideo').isVisible());assert(await page.locator('#socialShareDownload').isDisabled());
   await page.locator('[data-share-close]').click();
   await page.evaluate(()=>{const a=document.createElement('a');a.id='videoDownloadLink';a.href=URL.createObjectURL(new Blob(['mock-video-file'],{type:'video/webm'}));a.download='APANAM-test.webm';a.dataset.projectSignature='initial';document.body.append(a);});
   await page.locator('#apanamSocialShare').click();await page.waitForFunction(()=>!document.getElementById('socialShareNative').disabled);
   await page.locator('#socialShareCaption').fill('टेस्ट वीडियो');await page.locator('[data-platform="WhatsApp"]').click();
   const calls=await page.evaluate(()=>window.shareCalls);assert.deepEqual(calls,[{name:'APANAM-test.webm',type:'video/webm',size:15,text:'टेस्ट वीडियो'}]);
   await page.evaluate(()=>window.cancelShare=true);await page.locator('#socialShareNative').click();assert.match(await page.locator('#socialShareStatus').innerText(),/रद्द/);
   await page.evaluate(()=>window.shareSupported=false);await page.locator('[data-platform="Instagram"]').click();
   assert.match(await page.locator('#socialShareStatus').innerText(),/Download बटन/);assert(await page.locator('#socialShareNative').isDisabled());
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#socialShareDownload').click()]);
   assert.equal(download.suggestedFilename(),'APANAM-test.webm');assert.match(await page.locator('#socialShareStatus').innerText(),/डाउनलोड का अनुरोध/);
   await page.evaluate(()=>window.testSignature='changed');await page.locator('#socialShareDownload').click();
   assert.match(await page.locator('#socialShareStatus').innerText(),/बदलाव हुए/);assert(await page.locator('#socialShareDownload').isDisabled());
   await page.locator('[data-share-close]').click();
   await page.evaluate(()=>{const a=document.getElementById('videoDownloadLink');a.href='https://example.org/video.webm';a.dataset.projectSignature=window.testSignature;});
   await page.locator('#apanamSocialShare').click();assert.match(await page.locator('#socialShareStatus').innerText(),/केवल इसी एडिटर/);
   assert(await page.locator('#socialShareDownload').isDisabled());
   await context.close();console.log('PASS: '+(mobile?'mobile':'desktop')+' local file share, explicit download, stale file and foreign URL blocked');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
