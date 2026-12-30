(()=>{'use strict';
const $=id=>document.getElementById(id), root='https://openrouter.ai/api/v1/', pendingKey='apanam-own-ai-pkce-v1', FREE='openrouter/free';
let key='',busy=false,connecting=false,loading=false,models=new Map(),result='',generation=0;
const note=(id,msg)=>{$(id).textContent=msg;};
function sync(){
 const paid=$('mode').value==='paid';
 $('paidPanel').hidden=!paid;
 $('connect').disabled=connecting||busy||!!key;
 $('disconnect').disabled=!key||busy;
 $('refreshModels').disabled=loading||busy||!key;
 $('generate').disabled=!key||busy||connecting||!$('prompt').value.trim()||!$('privacyConsent').checked||(paid&&(!models.has($('model').value)||!$('paidConsent').checked));
 $('mode').disabled=$('model').disabled=$('task').disabled=$('prompt').disabled=$('privacyConsent').disabled=$('paidConsent').disabled=busy;
 $('copy').disabled=!result||busy;
 $('clear').disabled=busy;
}
async function json(path,options={},auth=false){
 const headers={'Accept':'application/json',...options.headers};
 if(auth){if(!key)throw Error('पहले अपना OpenRouter अकाउंट कनेक्ट करें।');headers.Authorization='Bearer '+key;}
 if(options.body)headers['Content-Type']='application/json';
 const response=await fetch(root+path,{...options,headers,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
 if(!response.ok){const messages={401:'कनेक्शन अमान्य या expired है। दोबारा कनेक्ट करें।',402:'OpenRouter बैलेंस या खर्च सीमा पूरी हो गई।',429:'मुफ्त सीमा या rate limit पूरी हो गई। बाद में खुद प्रयास करें।'};throw Error(messages[response.status]||'OpenRouter अनुरोध सफल नहीं हुआ (HTTP '+response.status+')।');}
 return response.json();
}
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
async function connect(){
 if(connecting||key)return;
 connecting=true;sync();
 try{
 if(!crypto.subtle||location.protocol!=='https:')throw Error('सुरक्षित HTTPS पेज पर खोलें।');
 const limit=Number($('budget').value);
 if(!Number.isFinite(limit)||limit<.01||limit>10||Math.abs(limit*100-Math.round(limit*100))>.00001)throw Error('USD 0.01 से 10 तक की सीमा चुनें।');
 const verifier=random(),state=random(),challenge=b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 const callback=location.origin+location.pathname;
 sessionStorage.setItem(pendingKey,JSON.stringify({verifier,state,created:Date.now()}));
 const url=new URL('https://openrouter.ai/auth');
 for(const [k,v] of Object.entries({callback_url:callback,code_challenge:challenge,code_challenge_method:'S256',state,key_label:'APANAM Own AI',limit:limit.toFixed(2),expiration:'1-day'}))url.searchParams.set(k,v);
 location.assign(url.toString());
 }catch(e){note('accountStatus',e.message);connecting=false;sync();}
}
async function callback(){
 const params=new URLSearchParams(location.search),code=params.get('code'),state=params.get('state');
 if(!params.has('code')&&!params.has('error'))return;
 history.replaceState(null,'',location.pathname);
 connecting=true;sync();
 try{
 const raw=sessionStorage.getItem(pendingKey);sessionStorage.removeItem(pendingKey);
 const pending=raw?JSON.parse(raw):null;
 if(!code||!pending||state!==pending.state||typeof pending.verifier!=='string'||Date.now()-pending.created>600000||Date.now()<pending.created)throw Error('अनुमति अनुरोध अमान्य या समाप्त हो गया। फिर से कनेक्ट करें।');
 const data=await json('auth/keys',{method:'POST',body:JSON.stringify({code,code_verifier:pending.verifier,code_challenge_method:'S256'})});
 if(typeof data.key!=='string'||!data.key.startsWith('sk-or-'))throw Error('OpenRouter से वैध कुंजी नहीं मिली।');
 key=data.key;note('accountStatus','आपका OpenRouter अकाउंट कनेक्ट है। AI उपयोग आपके अकाउंट से होगा।');
 }catch(e){key='';note('accountStatus','कनेक्शन पूरा नहीं हुआ। '+e.message);}finally{connecting=false;sync();}
}
function disconnect(){
 key='';generation++;models.clear();$('model').replaceChildren(new Option('मॉडल चुनें',''));$('mode').value='free';$('paidConsent').checked=false;$('privacyConsent').checked=false;clear();
 note('accountStatus','स्थानीय कनेक्शन हट गया। OpenRouter Key settings से कुंजी revoke कर सकते हैं।');note('rates','दरें लोड नहीं हुईं।');sync();
}
const rate=v=>v===null||v===undefined||v===''?NaN:Number(v);
function paidModel(m){
 if(typeof m.id!=='string'||m.id.includes(':free')||m.id.startsWith('openrouter/'))return null;
 const p=rate(m.pricing?.prompt),c=rate(m.pricing?.completion),r=rate(m.pricing?.request??0);
 if(![p,c,r].every(Number.isFinite)||p<0||c<0||r!==0||p+c===0||p>0.00001||c>0.00002)return null;
 if(!m.architecture?.input_modalities?.includes('text')||!m.architecture?.output_modalities?.includes('text'))return null;
 return {id:m.id,name:String(m.name||m.id),prompt:p*1e6,completion:c*1e6};
}
async function refreshModels(){
 if(loading||busy||!key)return;
 const seq=generation;loading=true;$('paidConsent').checked=false;models.clear();$('model').replaceChildren(new Option('मॉडल चुनें',''));note('rates','OpenRouter से दरें लोड हो रही हैं…');sync();
 try{
 const data=await json('models');
 if(seq!==generation||!key)return;
 const options=(Array.isArray(data.data)?data.data:[]).map(paidModel).filter(Boolean).sort((a,b)=>a.prompt+a.completion-b.prompt-b.completion);
 for(const m of options){if(models.has(m.id))continue;models.set(m.id,m);$('model').add(new Option(m.name+' — '+m.id,m.id));}
 note('rates',models.size?'मॉडल चुनकर उसकी वर्तमान दर देखें।':'योग्य पेड टेक्स्ट मॉडल उपलब्ध नहीं हैं।');
 }catch(e){if(seq===generation)note('rates',e.message);}finally{loading=false;sync();}
}
function showRates(){
 const m=models.get($('model').value);$('paidConsent').checked=false;
 note('rates',m?'इनपुट अधिकतम $'+m.prompt.toFixed(6)+' / 10 लाख टोकन · आउटपुट अधिकतम $'+m.completion.toFixed(6)+' / 10 लाख टोकन · अलग प्रति-अनुरोध शुल्क $0।':'मॉडल चुनें।');sync();
}
function clear(){
 result='';$('prompt').value='';$('privacyConsent').checked=false;$('paidConsent').checked=false;note('result','आपका उत्तर यहाँ आएगा।');note('status','');note('usage','');sync();
}
async function generate(){
 if(busy||!key||!$('privacyConsent').checked)return;
 const prompt=$('prompt').value.trim(),paid=$('mode').value==='paid',m=models.get($('model').value);
 if(!prompt||prompt.length>2000||paid&&(!m||!$('paidConsent').checked))return;
 if(/(sk-or-|sb_secret_|password\s*[:=]|otp\s*[:=]|\b\d{16}\b)/i.test(prompt)){note('status','कृपया निजी credentials हटाएँ।');return;}
 busy=true;result='';note('result','');note('usage','');note('status','जवाब तैयार हो रहा है…');sync();
 const seq=generation;
 try{
 if(paid){
 const info=(await json('key',{},true)).data;
 if(!info||typeof info.limit!=='number'||info.limit<=0||info.limit>10||typeof info.limit_remaining!=='number'||info.limit_remaining<=0)throw Error('पेड उपयोग के लिए OpenRouter पर सकारात्मक और अधिकतम $10 की सीमित API कुंजी चाहिए। Key settings में सीमा जाँचें।');
 }
 const body={model:paid?m.id:FREE,messages:[{role:'user',content:'कार्य: '+$('task').value+'\nअनुरोध: '+prompt}],max_tokens:512,stream:false,provider:paid?{allow_fallbacks:false,max_price:{prompt:m.prompt,completion:m.completion,request:0}}:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0}}};
 const response=await json('chat/completions',{method:'POST',body:JSON.stringify(body)},true);
 if(seq!==generation)return;
 const answer=response.choices?.[0]?.message?.content;
 if(typeof answer!=='string'||!answer.trim())throw Error('प्रदाता ने टेक्स्ट उत्तर नहीं लौटाया।');
 result=answer;note('result',result);
 const cost=response.usage?.cost;
 note('usage','मॉडल: '+(response.model||body.model)+' · '+(typeof cost==='number'&&Number.isFinite(cost)?'OpenRouter द्वारा रिपोर्ट किया गया खर्च: $'+cost.toFixed(8):'खर्च की पुष्टि OpenRouter Activity में करें।'));
 note('status',!paid&&typeof cost==='number'&&cost>0?'चेतावनी: मुफ्त अनुरोध पर provider ने खर्च रिपोर्ट किया; OpenRouter Activity जाँचें।':'जवाब तैयार है।');
 }catch(e){if(seq===generation)note('status',e.message+' कोई स्वतः retry नहीं भेजी गई। यदि अनुरोध provider तक पहुँचा हो तो उसका खर्च Activity में जाँचें।');}
 finally{busy=false;$('privacyConsent').checked=false;$('paidConsent').checked=false;sync();}
}
function local(kind){
 const t=$('localTopic').value.trim();note('localResult',!t?'पहले विषय लिखें।':kind==='story'?'शीर्षक: '+t+'\n1. पात्र और स्थान का परिचय।\n2. समस्या या लक्ष्य।\n3. पहला प्रयास और बाधा।\n4. समाधान की कोशिश।\n5. परिणाम और सीख।':'विषय: '+t+'\nमुख्य शीर्षक: [स्पष्ट फायदा]\nविवरण: [उत्पाद या सेवा की विशेषता]\nऑफर: [सत्यापित कीमत और तारीख]\nCTA: [संपर्क या खरीदने का तरीका]');}
$('connect').onclick=connect;$('disconnect').onclick=disconnect;$('refreshModels').onclick=refreshModels;$('model').onchange=showRates;$('generate').onclick=generate;$('clear').onclick=clear;
$('mode').onchange=()=>{$('paidConsent').checked=false;$('privacyConsent').checked=false;sync();if($('mode').value==='paid'&&key&&!models.size)refreshModels();};
for(const id of ['prompt','privacyConsent','paidConsent','task'])$(id).addEventListener('input',()=>{if(id==='prompt'||id==='task'){$('paidConsent').checked=false;$('privacyConsent').checked=false;}sync();});
$('copy').onclick=async()=>{if(!result)return;try{await navigator.clipboard.writeText(result);note('status','उत्तर कॉपी हुआ।');}catch{note('status','कॉपी नहीं हो सका; उत्तर चुनकर कॉपी करें।');}};
$('localStory').onclick=()=>local('story');$('localAd').onclick=()=>local('ad');
window.addEventListener('pagehide',()=>{key='';generation++;});
window.addEventListener('pageshow',e=>{if(e.persisted){disconnect();}});
sync();callback();
})();