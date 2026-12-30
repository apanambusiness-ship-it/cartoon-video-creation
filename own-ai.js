(()=>{'use strict';
const PAID_LIVE=false; // Enable only after real provider tests and owner approval.
const $=id=>document.getElementById(id), root='https://openrouter.ai/api/v1/', pendingKey='apanam-own-ai-pkce-v1', FREE='openrouter/free';
let key='',busy=false,connecting=false,loading=false,models=new Map(),result='',generation=0;
let freeModels=new Map(),freeLoading=false,drafts=[];
const sceneSettings=[['plain','सादा रंग / अपनी फोटो'],['park','पार्क'],['classroom','कक्षा'],['shop','दुकान']];
const sceneCharacters=[['person','इंसान'],['smile','स्माइली'],['cat','बिल्ली']];
const sceneMotions=[['bounce','उछलना'],['slide','चलना'],['still','स्थिर'],['wave','हाथ हिलाना (इंसान)']];
const choice=(options,value,fallback)=>options.some(([v])=>v===value)?value:fallback;
const seconds=value=>Math.min(15,Math.max(1,Math.round(Number(value)||8)));

let imageModels=new Map(), imageEndpoints=new Map(), imageLoading=false, imageVersion=0, imageUrl='';
const note=(id,msg)=>{$(id).textContent=msg;};
function sync(){
 const paid=$('mode').value==='paid';
 $('paidModeOption').disabled=!PAID_LIVE;
 $('paidAvailability').hidden=PAID_LIVE;
 $('paidPanel').hidden=!paid;
 $('freeModelPanel').hidden=paid;
 $('freeModel').disabled=busy||freeLoading;
 $('refreshFree').disabled=busy||freeLoading;
 $('sendScenes').disabled=busy||!drafts.length;
 $('listenScenes').disabled=busy||!drafts.length;

 $('connect').disabled=connecting||busy||!!key;
 $('disconnect').disabled=!key||busy;
 $('refreshModels').disabled=loading||busy||!key;
 $('generate').disabled=!key||busy||connecting||!$('prompt').value.trim()||!$('privacyConsent').checked||(paid&&(!PAID_LIVE||!models.has($('model').value)||!$('paidConsent').checked));
 $('mode').disabled=$('model').disabled=$('task').disabled=$('prompt').disabled=$('privacyConsent').disabled=$('paidConsent').disabled=busy;
 $('copy').disabled=!result||busy;
 $('clear').disabled=busy;
 $('convertStory').disabled=busy;$('sampleStory').disabled=busy;
 syncImage();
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
 key='';generation++;resetImage();models.clear();$('model').replaceChildren(new Option('मॉडल चुनें',''));$('mode').value='free';$('paidConsent').checked=false;$('privacyConsent').checked=false;clear();
 note('accountStatus','स्थानीय कनेक्शन हट गया। OpenRouter Key settings से कुंजी revoke कर सकते हैं।');note('rates','दरें लोड नहीं हुईं।');sync();
}
const rate=v=>v===null||v===undefined||v===''?NaN:Number(v);
function freeModel(m){
 if(typeof m?.id!=='string'||!validSlug.test(m.id)||!m.id.endsWith(':free'))return null;
 const zero=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number(v)===0;
 if(!zero(m.pricing?.prompt)||!zero(m.pricing?.completion)||Object.values(m.pricing).some(v=>!zero(v)))return null;
 if(!m.architecture?.input_modalities?.includes('text')||!m.architecture?.output_modalities?.includes('text'))return null;
 return {id:m.id,name:String(m.name||m.id)};
}
async function refreshFree(){
 if(freeLoading||busy)return;
 freeLoading=true;freeModels.clear();$('freeModel').replaceChildren(new Option('स्वचालित · केवल मुफ्त मॉडल',FREE));$('freeModel').value=FREE;$('privacyConsent').checked=false;
 note('freeModelStatus','मुफ्त मॉडल की सूची जाँची जा रही है…');sync();
 try{
 const data=await json('models');
 for(const row of (Array.isArray(data.data)?data.data:[]).map(freeModel).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name))){
 if(freeModels.has(row.id))continue;freeModels.set(row.id,row);$('freeModel').add(new Option(row.name+' — '+row.id,row.id));
 }
 note('freeModelStatus',freeModels.size?'केवल शून्य सूची दर वाले :free टेक्स्ट मॉडल दिख रहे हैं। उपलब्धता बदल सकती है।':'अभी अलग मुफ्त मॉडल नहीं मिले। स्वचालित मुफ्त राउटर इस्तेमाल करें।');
 }catch(e){note('freeModelStatus',e.message+' स्वचालित मुफ्त विकल्प अभी भी उपलब्ध है।');}finally{freeLoading=false;sync();}
}
function paidModel(m){
 if(typeof m.id!=='string'||m.id.includes(':free')||m.id.startsWith('openrouter/'))return null;
 const p=rate(m.pricing?.prompt),c=rate(m.pricing?.completion),r=rate(m.pricing?.request??0);
 if(![p,c,r].every(Number.isFinite)||p<0||c<0||r!==0||p+c===0||p>0.00001||c>0.00002)return null;
 if(!m.architecture?.input_modalities?.includes('text')||!m.architecture?.output_modalities?.includes('text'))return null;
 return {id:m.id,name:String(m.name||m.id),prompt:p*1e6,completion:c*1e6};
}
async function refreshModels(){
 if(!PAID_LIVE||loading||busy||!key)return;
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
const sceneHeader=/^\s*(?:#{1,6}\s*)?(?:\*{1,2})?\s*(?:सीन|दृश्य|scene)\s*[0-9०-९]+\s*[:.)\-–—]?\s*(.*)$/i;
const cleanText=s=>String(s).replace(/\*\*|__|^#{1,6}\s*/g,'').trim();
function inlineText(parent,line){
 // Text nodes only; model output is never interpreted as HTML or executable links.
 const parts=String(line).split(/(\*\*[^*\n]+\*\*)/g);
 for(const part of parts){
 if(!part)continue;
 if(part.startsWith('**')&&part.endsWith('**')){const b=document.createElement('strong');b.textContent=part.slice(2,-2);parent.append(b);}
 else parent.append(document.createTextNode(part));
 }
}
function renderAnswer(answer){
 const area=$('result');area.replaceChildren();
 for(const line of answer.split(/\r?\n/)){
 if(!line.trim())continue;
 if(/^\s*[-*_]{3,}\s*$/.test(line)){area.append(document.createElement('hr'));continue;}
 const heading=line.match(/^\s*#{1,6}\s+(.+)/)||line.match(/^\s*(\*\*.+\*\*)\s*$/)||(sceneHeader.test(line)?[line,line]:null);
 const node=document.createElement(heading?'h3':'p');
 inlineText(node,heading?cleanText(heading[1]):line);area.append(node);
 }
}
function extractScenes(answer,{paragraphs=false}={}){
 const rows=[];let current=null;
 for(const line of answer.split(/\r?\n/)){
 const match=line.match(sceneHeader);
 if(match){if(current)rows.push(current);current={title:cleanText(match[1])||'दृश्य',lines:[]};continue;}
 if(current&&line.trim()&&!/^\s*[-*_]{3,}\s*$/.test(line))current.lines.push(cleanText(line).replace(/^\*|\*$/g,''));
 }
 if(current)rows.push(current);
 if(!rows.length&&paragraphs){
 for(const block of answer.split(/\r?\n\s*\r?\n/)){
 const caption=block.split(/\r?\n/).map(line=>cleanText(line)).filter(line=>line&&!/^[-*_]{3,}$/.test(line)).join(' ').trim();
 if(caption)rows.push({title:'दृश्य '+(rows.length+1),lines:[caption]});
 }
 }
 const usable=rows.map(row=>({title:row.title,caption:row.lines.join(' ').trim()})).filter(row=>row.caption);
 const truncated=usable.length>10||usable.some(row=>row.title.length>80||row.caption.length>220);
 return {scenes:usable.slice(0,10).map((row,i)=>({title:row.title.slice(0,80),caption:row.caption.slice(0,220),duration:8,sceneSetting:'plain',characterType:'person',motion:i%2?'slide':'bounce'})),truncated};
}
function draftTiming(){
 const n=drafts.reduce((sum,s)=>sum+seconds(s.duration),0);
 note('sceneTiming',drafts.length+' सीन · अनुमानित '+n+' सेकंड (आवाज़ बनने पर समय बदल सकता है)');
}
function sceneSelect(i,label,values,value,onChange){
 const wrap=document.createElement('div'),name=document.createElement('label'),select=document.createElement('select');
 const id='draft-'+i+'-'+label.replace(/\s+/g,'-');name.textContent=label;name.htmlFor=id;select.id=id;
 select.setAttribute('aria-label','सीन '+(i+1)+' '+label);
 for(const [v,t] of values)select.append(new Option(t,v));
 select.value=String(value);select.onchange=()=>onChange(select.value);wrap.append(name,select);return wrap;
}
function resetDrafts(){drafts=[];$('sceneDrafts').replaceChildren();$('sceneTools').hidden=true;window.speechSynthesis?.cancel();}
function buildDrafts(answer,options={}){
 const parsed=extractScenes(answer,options);
 if(!parsed.scenes.length){if(!options.paragraphs)resetDrafts();return false;}
 resetDrafts();drafts=parsed.scenes;
 const root=$('sceneDrafts');
 drafts.forEach((scene,i)=>{
 const card=document.createElement('div');card.className='scene-draft';
 const heading=document.createElement('h4');heading.textContent='सीन '+(i+1);
 const title=document.createElement('input');title.type='text';title.maxLength=80;title.value=scene.title;title.setAttribute('aria-label','सीन '+(i+1)+' शीर्षक');title.oninput=()=>{scene.title=title.value;};
 const caption=document.createElement('textarea');caption.maxLength=220;caption.value=scene.caption;caption.setAttribute('aria-label','सीन '+(i+1)+' कैप्शन');
 const counter=document.createElement('p');counter.className='muted';counter.textContent=caption.value.length+' / 220 अक्षर';caption.oninput=()=>{scene.caption=caption.value;counter.textContent=caption.value.length+' / 220 अक्षर';};
 const settings=document.createElement('div');settings.className='grid scene-settings';
 settings.append(
 sceneSelect(i,'दृश्य',sceneSettings,scene.sceneSetting,v=>{scene.sceneSetting=v;}),
 sceneSelect(i,'पात्र',sceneCharacters,scene.characterType,v=>{scene.characterType=v;}),
 sceneSelect(i,'गति',sceneMotions,scene.motion,v=>{scene.motion=v;}),
 sceneSelect(i,'अवधि (सेकंड)',Array.from({length:15},(_,j)=>[String(j+1),String(j+1)]),scene.duration,v=>{scene.duration=seconds(v);draftTiming();})
 );
 card.append(heading,title,caption,counter,settings);root.append(card);
 });
 $('sceneTools').hidden=false;draftTiming();note('sceneStatus',drafts.length+' सीन तैयार। '+(parsed.truncated?'कुछ टेक्स्ट या सीन सीमा (10 सीन, 220 अक्षर) के कारण छोटे किए गए हैं; मूल कहानी से संपादित करें। ':'')+'एडिटर में भेजने से पहले शीर्षक और कैप्शन जाँचें। केवल दृश्य की सामग्री और सेटिंग भेजी जाएँगी; API कुंजी नहीं।');sync();
 return true;
}
function convertStory(){
 if(busy)return;
 const story=$('pasteStory').value.trim();
 if(!story||story.length>12000){note('pasteStatus','1 से 12000 अक्षरों की कहानी लिखें या पेस्ट करें।');return;}
 if(!buildDrafts(story,{paragraphs:true})){note('pasteStatus','सीन शीर्षक के नीचे संवाद या विवरण लिखें। पुराने सीन नहीं बदले गए।');return;}
 note('pasteStatus',drafts.length+' सीन तैयार — कोई API अनुरोध नहीं।');
 $('sceneHeading').focus();$('sceneHeading').scrollIntoView({behavior:'smooth',block:'start'});
}
function listenDrafts(){
 const synth=window.speechSynthesis;
 const voice=synth?.getVoices().find(v=>v.localService&&/^hi(?:[-_]|$)/i.test(v.lang));
 if(!voice){note('sceneStatus','इस डिवाइस में स्थानीय हिंदी आवाज़ नहीं मिली। कार्टून एडिटर में मुफ्त हिंदी मशीन आवाज़ बनाएँ।');return;}
 synth.cancel();
 const utterance=new SpeechSynthesisUtterance(drafts.map(s=>s.caption).join(' । '));utterance.voice=voice;utterance.lang=voice.lang;utterance.rate=.95;synth.speak(utterance);
 note('sceneStatus','स्थानीय आवाज़ का पूर्वावलोकन। वीडियो की ऑडियो फ़ाइल एडिटर में बनाएं।');
}
function sendDrafts(){
 if(!drafts.length||busy)return;
 const scenes=drafts.map(s=>({title:s.title.trim().slice(0,80),caption:s.caption.trim().slice(0,220),duration:seconds(s.duration),sceneSetting:choice(sceneSettings,s.sceneSetting,'plain'),characterType:choice(sceneCharacters,s.characterType,'person'),motion:choice(sceneMotions,s.motion,'bounce')}));
 if(scenes.some(s=>!s.title||!s.caption)){note('sceneStatus','हर सीन का शीर्षक और कैप्शन भरें।');return;}
 try{sessionStorage.setItem('apanam-own-ai-scenes-v1',JSON.stringify({version:1,created:Date.now(),scenes}));location.assign('cartoon-video.html');}
 catch{note('sceneStatus','ब्राउज़र में सीन भेजना संभव नहीं हुआ। उत्तर कॉपी करके एडिटर खोलें।');}
}
function clear(){
 resetDrafts();result='';$('prompt').value='';$('privacyConsent').checked=false;$('paidConsent').checked=false;note('result','आपका उत्तर यहाँ आएगा।');note('status','');note('usage','');sync();
}
async function generate(){
 if(busy||!key||!$('privacyConsent').checked)return;
 const prompt=$('prompt').value.trim(),paid=$('mode').value==='paid',m=models.get($('model').value),selectedFree=$('freeModel').value;
 if(!paid&&selectedFree!==FREE&&!freeModels.has(selectedFree)){note('status','कृपया सत्यापित मुफ्त मॉडल चुनें।');return;}
 if(!prompt||prompt.length>2000||paid&&(!PAID_LIVE||!m||!$('paidConsent').checked))return;
 if(/(sk-or-|sb_secret_|password\s*[:=]|otp\s*[:=]|\b\d{16}\b)/i.test(prompt)){note('status','कृपया निजी credentials हटाएँ।');return;}
 busy=true;resetDrafts();result='';note('result','');note('usage','');note('status','जवाब तैयार हो रहा है…');sync();
 const seq=generation;
 try{
 if(paid){
 const info=(await json('key',{},true)).data;
 if(!info||typeof info.limit!=='number'||info.limit<=0||info.limit>10||typeof info.limit_remaining!=='number'||info.limit_remaining<=0)throw Error('पेड उपयोग के लिए OpenRouter पर सकारात्मक और अधिकतम $10 की सीमित API कुंजी चाहिए। Key settings में सीमा जाँचें।');
 }
 const scriptTask=$('task').value==='कार्टून वीडियो स्क्रिप्ट और सीन';
 const guide=scriptTask?'\nमौलिक पात्रों वाली कहानी लिखें। हर दृश्य नई लाइन में "सीन 1: शीर्षक" जैसे शीर्षक से शुरू करें, फिर छोटा (220 अक्षरों तक) हिंदी कैप्शन या संवाद दें।': '';
 const body={model:paid?m.id:selectedFree,messages:[{role:'user',content:'कार्य: '+$('task').value+'\nअनुरोध: '+prompt+guide}],max_tokens:scriptTask&&!paid?1024:512,stream:false,provider:paid?{allow_fallbacks:false,max_price:{prompt:m.prompt,completion:m.completion,request:0}}:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0}}};
 const response=await json('chat/completions',{method:'POST',body:JSON.stringify(body)},true);
 if(seq!==generation)return;
 const answer=response.choices?.[0]?.message?.content;
 if(typeof answer!=='string'||!answer.trim())throw Error('प्रदाता ने टेक्स्ट उत्तर नहीं लौटाया।');
 result=answer;renderAnswer(result);buildDrafts(result);
 const cost=response.usage?.cost;
 note('usage','मॉडल: '+(response.model||body.model)+' · '+(typeof cost==='number'&&Number.isFinite(cost)?'OpenRouter द्वारा रिपोर्ट किया गया खर्च: $'+cost.toFixed(8):'खर्च की पुष्टि OpenRouter Activity में करें।'));
 note('status',!paid&&typeof cost==='number'&&cost>0?'चेतावनी: मुफ्त अनुरोध पर provider ने खर्च रिपोर्ट किया; OpenRouter Activity जाँचें।':'जवाब तैयार है।');
 }catch(e){if(seq===generation)note('status',e.message+' कोई स्वतः retry नहीं भेजी गई। यदि अनुरोध provider तक पहुँचा हो तो उसका खर्च Activity में जाँचें।');}
 finally{busy=false;$('privacyConsent').checked=false;$('paidConsent').checked=false;sync();}
}
function local(kind){
 const t=$('localTopic').value.trim();note('localResult',!t?'पहले विषय लिखें।':kind==='story'?'शीर्षक: '+t+'\n1. पात्र और स्थान का परिचय।\n2. समस्या या लक्ष्य।\n3. पहला प्रयास और बाधा।\n4. समाधान की कोशिश।\n5. परिणाम और सीख।':'विषय: '+t+'\nमुख्य शीर्षक: [स्पष्ट फायदा]\nविवरण: [उत्पाद या सेवा की विशेषता]\nऑफर: [सत्यापित कीमत और तारीख]\nCTA: [संपर्क या खरीदने का तरीका]');}
$('refreshFree').onclick=refreshFree;$('freeModel').onchange=()=>{$('privacyConsent').checked=false;sync();};$('sendScenes').onclick=sendDrafts;$('listenScenes').onclick=listenDrafts;$('stopSpeech').onclick=()=>window.speechSynthesis?.cancel();
$('connect').onclick=connect;$('disconnect').onclick=disconnect;$('refreshModels').onclick=refreshModels;$('model').onchange=showRates;$('generate').onclick=generate;$('clear').onclick=clear;
$('mode').onchange=()=>{$('paidConsent').checked=false;$('privacyConsent').checked=false;sync();if($('mode').value==='paid'&&key&&!models.size)refreshModels();};
for(const id of ['prompt','privacyConsent','paidConsent','task'])$(id).addEventListener('input',()=>{if(id==='prompt'||id==='task'){$('paidConsent').checked=false;$('privacyConsent').checked=false;}sync();});
$('copy').onclick=async()=>{if(!result)return;try{await navigator.clipboard.writeText(result);note('status','उत्तर कॉपी हुआ।');}catch{note('status','कॉपी नहीं हो सका; उत्तर चुनकर कॉपी करें।');}};
$('convertStory').onclick=convertStory;$('sampleStory').onclick=()=>{if(!$('pasteStory').value.trim()){$('pasteStory').value='सीन 1: जंगल की सुबह\nछोटू खरगोश चमकती किरण देखकर खुशी से उछलता है।\n\nसीन 2: नया दोस्त\nझटपट छोटू को जादुई पेड़ का रास्ता दिखाता है।\n\nसीन 3: जादुई पेड़\nदोनों हँसते हुए पेड़ से नई कहानी सुनते हैं।';note('pasteStatus','उदाहरण तैयार है। इसे संपादित करके सीन बनाएँ।');}else note('pasteStatus','आपकी कहानी मौजूद है। उदाहरण भरने से पहले टेक्स्ट स्वयं साफ करें।');};$('localStory').onclick=()=>local('story');$('localAd').onclick=()=>local('ad');
window.addEventListener('pagehide',()=>{window.speechSynthesis?.cancel();key='';generation++;imageVersion++;clearImageOutput();});
window.addEventListener('pageshow',e=>{if(e.persisted){disconnect();}});

function syncImage(){
 const active=PAID_LIVE&&!!key&&!busy;
 $('imageCatalog').disabled=!active||imageLoading;
 $('imageModel').disabled=!active||imageLoading||!imageModels.size;
 $('imageProvider').disabled=!active||imageLoading||!imageEndpoints.size;
 $('imagePrompt').disabled=!PAID_LIVE||busy;$('imageConsent').disabled=!PAID_LIVE||busy;
 $('imageGenerate').disabled=!active||imageLoading||!$('imagePrompt').value.trim()||!$('imageConsent').checked||!imageEndpoints.has($('imageProvider').value);
}
function clearImageOutput(){
 if(imageUrl)URL.revokeObjectURL(imageUrl);
 imageUrl='';$('imagePreview').removeAttribute('src');$('imagePreview').hidden=true;$('imageDownload').removeAttribute('href');$('imageDownload').hidden=true;note('imageUsage','');
}
function resetImage(){
 imageVersion++;imageModels.clear();imageEndpoints.clear();$('imageModel').replaceChildren(new Option('मॉडल चुनें',''));$('imageProvider').replaceChildren(new Option('प्रदाता चुनें',''));$('imageConsent').checked=false;$('imagePrompt').value='';clearImageOutput();note('imageStatus','');note('imageQuote','पहले अपना OpenRouter अकाउंट कनेक्ट करें।');
}
const validSlug=/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i;
const endpointPath=id=>'images/models/'+id.split('/').map(encodeURIComponent).join('/')+'/endpoints';
function fixedImageEndpoint(e){
 const slug=e.provider_slug,p=e.pricing;
 if(typeof slug!=='string'||!/^[a-z0-9][a-z0-9._/-]*$/i.test(slug)||!Array.isArray(p)||p.length!==1)return null;
 const item=p[0],price=item.cost_usd;
 if(item.billable!=='output_image'||item.unit!=='image'||item.variant||typeof price!=='number'||!Number.isFinite(price)||price<0||price>.5)return null;
 if(!e.input_modalities?.some(x=>x.type==='text')||!e.output_modalities?.some(x=>x.type==='image'))return null;
 // Reject endpoints requiring reference images, as this is a strict text-only path.
 const reference=e.input_modalities.find(x=>x.type==='image')?.supported_inputs?.references;
 if(reference?.min>0)return null;
 return {slug,name:String(e.provider_name||slug),price};
}
async function fetchImageCatalog(){
 if(!PAID_LIVE||!key||busy||imageLoading)return;
 const seq=++imageVersion;imageLoading=true;imageModels.clear();imageEndpoints.clear();$('imageModel').replaceChildren(new Option('मॉडल चुनें',''));$('imageProvider').replaceChildren(new Option('प्रदाता चुनें',''));$('imageConsent').checked=false;note('imageQuote','उपलब्ध इमेज मॉडल लोड हो रहे हैं…');sync();
 try{
 const res=await json('images/models');
 if(seq!==imageVersion||!key)return;
 for(const m of Array.isArray(res.data)?res.data:[]){
 if(typeof m.id!=='string'||!validSlug.test(m.id)||!m.architecture?.input_modalities?.includes('text')||!m.architecture?.output_modalities?.includes('image')||imageModels.has(m.id))continue;
 imageModels.set(m.id,String(m.name||m.id));$('imageModel').add(new Option(String(m.name||m.id)+' — '+m.id,m.id));
 }
 note('imageQuote',imageModels.size?'मॉडल चुनें; केवल स्पष्ट प्रति-इमेज दर वाले प्रदाता दिखेंगे।':'अभी कोई text-to-image मॉडल नहीं मिला।');
 }catch(e){if(seq===imageVersion)note('imageQuote',e.message);}finally{imageLoading=false;sync();}
}
async function fetchImageEndpoints(){
 if(!PAID_LIVE||!key||busy||imageLoading)return;
 const id=$('imageModel').value,seq=++imageVersion;imageEndpoints.clear();$('imageProvider').replaceChildren(new Option('प्रदाता चुनें',''));$('imageConsent').checked=false;
 if(!imageModels.has(id)){note('imageQuote','मॉडल चुनें।');sync();return;}
 imageLoading=true;note('imageQuote','प्रदाता की दर जाँची जा रही है…');sync();
 try{
 const res=await json(endpointPath(id));
 if(seq!==imageVersion||!key)return;
 if(res.id!==id)throw Error('मॉडल की दर सत्यापित नहीं हुई।');
 const rows=(Array.isArray(res.endpoints)?res.endpoints:[]).map(fixedImageEndpoint).filter(Boolean).sort((a,b)=>a.price-b.price);
 for(const row of rows){if(imageEndpoints.has(row.slug))continue;imageEndpoints.set(row.slug,row);$('imageProvider').add(new Option(row.name+' — $'+row.price.toFixed(4)+' / image',row.slug));}
 note('imageQuote',imageEndpoints.size?'प्रदाता चुनें और एक इमेज की दर देखें।':'इस मॉडल की स्पष्ट प्रति-इमेज दर ($0.50 या कम) उपलब्ध नहीं है। दूसरा मॉडल चुनें।');
 }catch(e){if(seq===imageVersion)note('imageQuote',e.message);}finally{imageLoading=false;sync();}
}
function showImageQuote(){
 const e=imageEndpoints.get($('imageProvider').value);$('imageConsent').checked=false;note('imageQuote',e?'1 इमेज · '+e.name+' · वर्तमान सूची दर $'+e.price.toFixed(4)+' (अंतिम शुल्क Provider Activity में)।':'प्रदाता चुनें।');sync();
}
function displayImage(item){
 const formats={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
 if(!item||typeof item.b64_json!=='string'||item.b64_json.length>24000000||!formats[item.media_type]||!/^[A-Za-z0-9+/]+={0,2}$/.test(item.b64_json))throw Error('सुरक्षित PNG/JPG/WebP इमेज प्राप्त नहीं हुई।');
 const bytes=Uint8Array.from(atob(item.b64_json),c=>c.charCodeAt(0));
 const png=bytes.length>8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,webp=bytes.length>12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 if(!(item.media_type==='image/png'&&png||item.media_type==='image/jpeg'&&jpg||item.media_type==='image/webp'&&webp))throw Error('प्रदाता ने गलत इमेज फॉर्मेट लौटाया।');
 clearImageOutput();
 imageUrl=URL.createObjectURL(new Blob([bytes],{type:item.media_type}));$('imagePreview').src=imageUrl;$('imagePreview').hidden=false;$('imageDownload').href=imageUrl;$('imageDownload').download='apanam-ai-image.'+formats[item.media_type];$('imageDownload').hidden=false;
}
async function generateImage(){
 if(!PAID_LIVE||!key||busy||imageLoading||!$('imageConsent').checked)return;
 const id=$('imageModel').value,sel=imageEndpoints.get($('imageProvider').value),prompt=$('imagePrompt').value.trim(),seq=generation;
 if(!imageModels.has(id)||!sel||!prompt||prompt.length>1000)return;
 if(/(sk-or-|sb_secret_|password\s*[:=]|otp\s*[:=]|\b\d{16}\b)/i.test(prompt)){note('imageStatus','कृपया निजी credentials हटाएँ।');return;}
 busy=true;clearImageOutput();note('imageStatus','दर और अपनी खर्च सीमा जाँच रहे हैं…');sync();
 try{
 const fresh=await json(endpointPath(id)),latest=fresh.id===id?(fresh.endpoints||[]).map(fixedImageEndpoint).find(x=>x?.slug===sel.slug):null;
 if(!latest||latest.price!==sel.price){imageEndpoints.clear();$('imageProvider').replaceChildren(new Option('प्रदाता दोबारा चुनें',''));note('imageQuote','दर बदल गई या अब उपलब्ध नहीं। मॉडल दोबारा चुनें।');throw Error('नया quote स्वीकार करने से पहले अनुरोध नहीं भेजा जाएगा।');}
 const info=(await json('key',{},true)).data;
 if(!info||typeof info.limit!=='number'||info.limit<=0||info.limit>10||typeof info.limit_remaining!=='number'||info.limit_remaining<=0||info.limit_remaining<latest.price)throw Error('पर्याप्त सीमित OpenRouter क्रेडिट/Key सीमा नहीं है।');
 if(seq!==generation||!key)return;
 const body={model:id,prompt,n:1,response_format:'b64_json',output_format:'png',stream:false,provider:{only:[latest.slug],allow_fallbacks:false}};
 note('imageStatus','एक इमेज बन रही है। पेज बंद करने पर भी प्रदाता शुल्क लगा सकता है।');
 const response=await json('images',{method:'POST',body:JSON.stringify(body)},true);
 if(seq!==generation)return;
 if(!Array.isArray(response.data)||response.data.length!==1)throw Error('प्रदाता ने अपेक्षित एक इमेज नहीं लौटाई।');
 displayImage(response.data[0]);
 const cost=response.usage?.cost;
 note('imageUsage',typeof cost==='number'&&Number.isFinite(cost)?'OpenRouter द्वारा रिपोर्ट किया गया खर्च: $'+cost.toFixed(6):'अंतिम खर्च OpenRouter Activity में जाँचें।');
 note('imageStatus',typeof cost==='number'&&cost>sel.price?'इमेज तैयार है। सूची दर से अधिक खर्च रिपोर्ट हुआ; OpenRouter Activity जाँचें।':'इमेज तैयार है। डाउनलोड कर सकते हैं।');
 }catch(e){if(seq===generation)note('imageStatus',e.message+' कोई स्वतः retry नहीं। यदि अनुरोध भेजा गया था तो Activity में खर्च जाँचें।');}
 finally{busy=false;$('imageConsent').checked=false;sync();}
}
$('imageCatalog').onclick=fetchImageCatalog;$('imageModel').onchange=fetchImageEndpoints;$('imageProvider').onchange=showImageQuote;$('imageGenerate').onclick=generateImage;
$('imagePrompt').addEventListener('input',()=>{$('imageConsent').checked=false;sync();});$('imageConsent').addEventListener('input',sync);

sync();callback();
})();