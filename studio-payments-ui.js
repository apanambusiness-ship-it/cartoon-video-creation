(()=>{'use strict';
const api=window.APANAM_CLOUD,main=document.querySelector('.admin-main');if(!api?.paymentRequest||!main||!document.getElementById('memberLogin'))return;
const section=document.createElement('section');section.id='studioPayments';section.innerHTML='<h2>Membership भुगतान</h2><p>पहली बार ₹10 देकर 15 दिन उपयोग करें। फिर जरूरत पर ₹100 देकर अगले 30 दिन।</p><form id="studioPaymentForm"><label>योजना<select name="plan"><option value="registration">Registration · ₹10 / 15 दिन</option><option value="manual">Renewal · ₹100 / 30 दिन</option></select></label><label>Payment के लिए मोबाइल नंबर<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" required></label><div class="admin-actions"><button id="studioPayButton" disabled>Checkout खोलें</button><button type="button" id="studioPaymentRefresh">Payment स्थिति Refresh</button><button type="button" id="studioPaymentConfirm" disabled>आखिरी payment जाँचें</button></div></form><p id="studioPaymentStatus" role="status" aria-live="polite"></p><dl class="profile-records" id="studioPaidValidity"></dl><details id="studioPaymentHistory"><summary>मेरे भुगतान देखें</summary><p>केवल इस account के भुगतान दिखते हैं। Trial सक्रिय होने से ₹10 भुगतान की पुष्टि नहीं होती; नीचे Production · सफल रिकॉर्ड देखें।</p><div id="studioPaymentHistoryRows" role="status" aria-live="polite"></div></details>';main.append(section);
const form=section.querySelector('form'),status=section.querySelector('#studioPaymentStatus'),pay=section.querySelector('#studioPayButton'),verify=section.querySelector('#studioPaymentConfirm'),refresh=section.querySelector('#studioPaymentRefresh'),validity=section.querySelector('#studioPaidValidity'),history=section.querySelector('#studioPaymentHistoryRows');let registration=null,busy=false,epoch=0,ready=null,lastOrder=new URLSearchParams(location.search).get('order_id'),lastOwner=null,sdkPromise=null;
function controls(){const reg=form.elements.plan.value==='registration';pay.disabled=busy||!ready?.enabled||(reg&&!ready?.registration_enabled);pay.textContent=reg?'₹10 का भुगतान करें':ready?.environment==='sandbox'?'Test checkout खोलें':'₹100 का भुगतान करें';verify.disabled=busy||!lastOrder||!api.user();refresh.disabled=busy;form.elements.plan.disabled=busy;form.elements.phone.disabled=busy;}
if(navigator.userAgent.includes('StudioPlay/1') || window.StudioBilling){
 const bridge=window.StudioBilling;
 form.elements.phone.required=false;
 form.elements.phone.closest('label').hidden=true;
 verify.hidden=true;
 refresh.textContent='खरीद पुनः जाँचें';
 pay.textContent='Google Play से भुगतान करें';
 const skus={registration:'studio_intro_15d',manual:'studio_renew_30d'};
 let waiting=false, timer, generation=0;
 function lock(value){
   waiting=value;
   refresh.disabled=value||!bridge;
   form.elements.plan.disabled=value;
   pay.disabled=value||!bridge||!api.user();
   clearTimeout(timer);
   if(value)timer=setTimeout(()=>{lock(false);status.textContent='खरीद पुनः जाँचें। दोबारा भुगतान न करें।';},120000);
 }
 async function update(){
   const owner=api.user()?.id;
   if(!owner)return;
   const config=await api.paymentRequest('status');
   const rows=await api.paidMemberships();
   if(owner!==api.user()?.id)return;
   const member=rows.find(r=>r.environment==='production');
   const registered=!!(member||config.registration?.paid);
   form.elements.plan.options[0].disabled=registered;
   if(registered)form.elements.plan.value='manual';
   const expiry=member?.expires_at||config.registration?.trial_ends_at;
   validity.textContent=expiry?'सदस्यता की अंतिम तारीख '+new Date(expiry).toLocaleDateString('hi-IN'):'';
   document.dispatchEvent(new CustomEvent('apanam-registration-status',{detail:{registered}}));
   await showHistory(()=>{if(owner!==api.user()?.id)throw Error('Account बदल गया');});
 }
 async function begin(restore){
   if(waiting)return;
   if(!bridge){status.textContent='Android System WebView अपडेट करें।';lock(false);return;}
   if(!api.user()){status.textContent='पहले Login करें।';lock(false);return;}
   const n=generation;
   lock(true);
   status.textContent='Google Play से जाँच हो रही है…';
   try{
     const sku=restore?'restore':skus[form.elements.plan.value];
     const result=await api.playRequest(restore?'restore':'prepare',{sku});
     if(n===generation)bridge.postMessage(JSON.stringify({sku,account:result.account}));
   }catch(e){if(n===generation){status.textContent=e.message;lock(false);}}
 }
 if(bridge)bridge.onmessage=async e=>{
   const n=generation;
   try{
     const msg=JSON.parse(e.data);
     if(msg.state==='verify'){
       lock(true);
       const result=await api.playRequest('verify',{sku:msg.sku,token:msg.token});
       if(n!==generation)return;
       status.textContent=result.test?'टेस्ट सफल। वास्तविक सदस्यता नहीं बदली।':'भुगतान सफल। सदस्यता अपडेट हो गई।';
       document.dispatchEvent(new Event('apanam-membership-updated'));
     }else status.textContent=({cancel:'भुगतान रद्द हुआ।',pending:'भुगतान लंबित है। दोबारा भुगतान न करें।',price:'कीमत मेल नहीं खाती।',account:'खरीद वाले खाते से Login करें।',empty:'कोई अधूरी खरीद नहीं मिली।'})[msg.state]||'Play उपलब्ध नहीं है। खरीद पुनः जाँचें।';
     await update().catch(()=>{});
   }catch(err){if(n===generation)status.textContent=err.message;}
   finally{if(n===generation)lock(false);}
 };
 form.onsubmit=e=>{e.preventDefault();begin(false);};
 refresh.onclick=()=>begin(true);
 document.addEventListener('apanam-cloud-session',()=>{
   generation++;lock(false);validity.replaceChildren();history.replaceChildren();
   form.elements.plan.options[0].disabled=false;form.elements.plan.value='registration';begin(true);
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!waiting&&api.user())begin(true);});
 lock(false);api.authReady.then(()=>begin(true));
 return;
}
form.elements.plan.onchange=controls;
async function work(fn){if(busy)return;busy=true;const owner=api.user()?.id,n=epoch;controls();try{if(!owner)throw Error('पहले verified account से Login करें।');await fn(()=>{if(epoch!==n||api.user()?.id!==owner)throw Error('Account बदल गया। फिर जाँचें।');});}catch(e){if(n===epoch)status.textContent=e.message;}finally{busy=false;controls();}}
function showValidity(rows){validity.replaceChildren();for(const row of rows){const label=document.createElement('dt'),value=document.createElement('dd');label.textContent=row.environment==='production'?'Paid Membership समाप्ति':'Sandbox test अवधि';value.textContent=new Date(row.expires_at).toLocaleString('hi-IN',{timeZone:'Asia/Kolkata'});validity.append(label,value);}}
async function showHistory(check){let data;try{data=await api.ownPayments();}catch(error){check();history.textContent='भुगतान इतिहास उपलब्ध नहीं: '+error.message;return;}check();history.replaceChildren();const rows=Array.isArray(data?.rows)?data.rows:[];if(!rows.length){history.textContent='इस account का कोई भुगतान रिकॉर्ड नहीं मिला।';return;}for(const row of rows){const item=document.createElement('p');const plan=row.plan==='registration'?'₹10 Registration':row.plan==='manual'?'₹100 Renewal':'Payment';const env=row.environment==='production'?'Production':'Sandbox test';const state=row.status==='paid'?'सफल':'अधूरा / Pending';const time=row.fulfilled_at||row.created_at;item.textContent=plan+' · '+env+' · '+state+(time?' · '+new Date(time).toLocaleString('hi-IN',{timeZone:'Asia/Kolkata'}):'');history.append(item);}if(Number(data.total)>rows.length){const more=document.createElement('p');more.textContent='पहले '+rows.length+' / '+data.total+' रिकॉर्ड दिख रहे हैं।';history.append(more);}}
async function load(){ready=null;validity.replaceChildren();await work(async check=>{const config=await api.paymentRequest('status');check();ready=config;const rows=await api.paidMemberships().catch(()=>[]);check();registration=config.registration||null;document.dispatchEvent(new CustomEvent('apanam-registration-status',{detail:{registered:!!registration?.paid||rows.some(row=>row.environment==='production')}}));if(registration?.paid){form.elements.plan.value='manual';}status.textContent=!config.configured?'Cashfree server keys जोड़ना बाकी है। Checkout बंद है।':!config.enabled?'₹10 checkout अभी बंद है। इस account से भुगतान नहीं होगा; सहायता से संपर्क करें।':config.environment==='sandbox'?'Sandbox TEST: असली पैसे / paid access नहीं।':'Live checkout: चुनी हुई योजना की वास्तविक राशि ली जाएगी।';const notice=main.querySelector('.admin-notice');if(notice)notice.textContent='Registration ₹10 / 15 दिन · Monthly ₹100 / 30 दिन। '+(config.environment==='production'&&config.enabled?'Live membership payment उपलब्ध है। ':'Payment की स्थिति नीचे देखें। ')+'Paid AI provider अभी सक्रिय नहीं है।';pay.textContent=config.environment==='sandbox'?'Test checkout खोलें':'Payment checkout खोलें';showValidity(rows);await showHistory(check);if(registration?.paid)status.textContent+=' ₹10 पहली Registration पहले ही मिली है। आगे ₹100 / 30 दिन चुनें।';else if(config.enabled&&!config.registration_enabled)status.textContent+=' ₹10 Registration अभी उपलब्ध नहीं है।';if(lastOrder&&!lastOwner)lastOwner=api.user().id;});}
async function sdk(){if(window.Cashfree)return window.Cashfree;if(!sdkPromise)sdkPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://sdk.cashfree.com/js/v3/cashfree.js';s.onload=()=>window.Cashfree?resolve(window.Cashfree):reject(Error('Checkout SDK नहीं खुला।'));s.onerror=()=>{s.remove();sdkPromise=null;reject(Error('Checkout खोलने के लिए Internet चाहिए।'));};document.head.append(s);});return sdkPromise;}
form.onsubmit=e=>{e.preventDefault();work(async check=>{if(!ready?.enabled)throw Error('Checkout अभी बंद है।');const plan=form.elements.plan.value,amount=plan==='manual'?100:10;
if(plan==='registration'&&!ready.registration_enabled)throw Error('₹10 checkout अभी उपलब्ध नहीं है।');
if(ready.environment==='production'&&!confirm('₹'+amount+' का वास्तविक payment checkout खोलें?'))return;const Cashfree=await sdk();check();const order=await api.paymentRequest('create',{plan,phone:form.elements.phone.value});check();lastOrder=order.order_id;lastOwner=api.user().id;if(order.paid){registration=order.registration;form.elements.plan.value='manual';status.textContent='₹10 पहली Registration पहले ही मिली है। ₹100 / 30 दिन चुनें।';return;}status.textContent='Checkout खुल रहा है। Membership server की पुष्टि के बाद मिलेगी।';await Cashfree({mode:order.environment}).checkout({paymentSessionId:order.payment_session_id,redirectTarget:'_self'});});};
async function confirmOrder(){return work(async check=>{if(lastOwner!==api.user()?.id)throw Error('इस account का checkout फिर खोलें।');const value=await api.paymentRequest('confirm',{order_id:lastOrder});check();if(value.paid){const rows=await api.paidMemberships();check();showValidity(rows);await showHistory(check);document.dispatchEvent(new Event('apanam-membership-updated'));const config=await api.paymentRequest('status');check();ready=config;registration=config.registration||null;document.dispatchEvent(new CustomEvent('apanam-registration-status',{detail:{registered:!!registration?.paid||rows.some(row=>row.environment==='production')}}));if(registration?.paid)form.elements.plan.value='manual';}status.textContent=value.paid?(value.environment==='sandbox'?'Sandbox payment सत्यापित हुआ। असली membership नहीं बदली।':'Payment सत्यापित हुआ; membership रिकॉर्ड सक्रिय है।'):'Payment अभी पूरा नहीं हुआ: '+(value.status||'Pending')+'। सफल payment हो चुका हो तो दोबारा पैसे भेजने से पहले स्थिति फिर जाँचें।';if(value.paid&&registration?.paid)status.textContent+=' अगली अवधि के लिए ₹100 / 30 दिन का भुगतान स्वयं करें।';if(value.paid&&value.environment==='production'){window.apanamMembershipPopup?.('भुगतान सफल','Membership सक्रिय है। अब Profile खोलें; चाहें तो बाद में भरें।');setTimeout(()=>{document.getElementById('studioHeaderAccount')?.querySelector('summary')?.click();document.getElementById('studioAccountMenu')?.querySelector('button')?.click();},500);}});}
verify.onclick=confirmOrder;
refresh.onclick=load;document.addEventListener('apanam-cloud-session',()=>{epoch++;registration=null;document.dispatchEvent(new CustomEvent('apanam-registration-status',{detail:{registered:false}}));ready=null;lastOrder=null;lastOwner=null;validity.replaceChildren();history.textContent='';form.elements.phone.value='';status.textContent=api.user()?'Payment स्थिति लोड हो रही है…':'Login करें, फिर payment देखें।';controls();if(api.user())load();});api.authReady.then(async()=>{if(api.user()){await load();if(lastOrder&&api.user()?.id===lastOwner)await confirmOrder();}else{status.textContent='Verified account से Login करें, फिर Payment स्थिति Refresh करें।';controls();}});
})();
