(()=>{
'use strict';
const storageKey='apanam-own-ai-scenes-v1',api=window.APANAM_CARTOON_PROJECT,root=document.querySelector('.controls');
if(!api||!root)return;
let pending;
try{pending=JSON.parse(sessionStorage.getItem(storageKey)||'null');}catch{return;}
if(!pending)return;
const age=Date.now()-pending.created;
if(pending.version!==1||!Number.isFinite(age)||age<0||age>30*60*1000||!Array.isArray(pending.scenes)||!pending.scenes.length||pending.scenes.length>10||pending.scenes.some(s=>!s||typeof s.title!=='string'||!s.title.trim()||s.title.length>80||typeof s.caption!=='string'||!s.caption.trim()||s.caption.length>220)){
 try{sessionStorage.removeItem(storageKey);}catch{}return;
}
const plain=s=>s.replace(/</g,'‹').replace(/>/g,'›');
const allowed=(value,values,fallback)=>values.includes(value)?value:fallback;
const duration=value=>typeof value==='number'&&Number.isFinite(value)?Math.min(15,Math.max(1,Math.round(value))):8;
const labels={plain:'सादा रंग',park:'पार्क',classroom:'कक्षा',shop:'दुकान',person:'इंसान',smile:'स्माइली',cat:'बिल्ली'};
const scenes=pending.scenes.map((s,i)=>({title:plain(s.title),caption:plain(s.caption),duration:duration(s.duration),background:['#312e81','#075985','#14532d','#7c2d12'][i%4],motion:allowed(s.motion,['bounce','slide','still','wave'],i%2?'slide':'bounce'),character:'#facc15',characterType:allowed(s.characterType,['person','smile','cat'],'person'),transition:'fade',titleColor:'#ffffff',captionColor:'#ffffff',titleSize:48,captionSize:30,captionPosition:'bottom',sceneSetting:allowed(s.sceneSetting,['plain','park','classroom','shop'],'plain')}));
const box=document.createElement('section');box.setAttribute('aria-label','AI से आए सीन');box.id='ownAiImport';
const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
box.append(make('h2','AI स्क्रिप्ट · '+scenes.length+' सीन तैयार'),make('p','इन सीन को मौजूदा वीडियो के अंत में जोड़ें। पुराने सीन, फोटो और ऑडियो नहीं हटेंगे।'));
const list=document.createElement('ol');for(const scene of scenes)list.append(make('li',scene.title+' — '+scene.caption+' · '+labels[scene.sceneSetting]+' · '+labels[scene.characterType]+' · '+scene.duration+' सेकंड'));box.append(list);
const add=make('button','वीडियो में सीन जोड़ें'),discard=make('button','आयात रद्द करें'),audio=make('button','मुफ्त हिंदी ऑडियो टूल पर जाएँ'),status=make('p','');
add.type=discard.type=audio.type='button';status.setAttribute('role','status');audio.hidden=true;box.append(add,discard,audio,status);
const clear=()=>{try{sessionStorage.removeItem(storageKey);}catch{}};
add.onclick=()=>{
 if(add.disabled)return;
 if(!api.append(scenes,[])){status.textContent='सीन नहीं जुड़े। अधिकतम 100 scenes और ब्राउज़र स्टोरेज जाँचें।';return;}
 clear();add.disabled=true;discard.hidden=true;list.hidden=true;audio.hidden=false;
 status.textContent=scenes.length+' सीन जुड़ गए। अब हर सीन में फोटो, कैप्शन और समय बदलें। मुफ्त हिंदी ऑडियो टूल सभी सीन की आवाज़ बना सकता है; मौजूदा ऑडियो हो तो उसकी पुष्टि करें।';
};
discard.onclick=()=>{clear();box.remove();};
audio.onclick=()=>{
 const button=document.getElementById('makeTextAudio');
 if(!button){status.textContent='Text से हिंदी आवाज़ टूल नहीं मिला। ऊपर आवाज़ टैब खोलकर देखें।';return;}
 // The simplified editor hides all other workspace pages; scrolling alone cannot reveal the tool.
 window.APANAM_VIDEO_WORKSPACE?.show('voice');
 const panel=button.closest('section');
 if(panel){panel.hidden=false;panel.classList.remove('collapsed');panel.querySelector(':scope > h2')?.setAttribute('aria-expanded','true');}
 button.scrollIntoView({behavior:'smooth',block:'center'});button.focus({preventScroll:true});
 status.textContent='मुफ्त Text से हिंदी आवाज़ टूल खोल दिया गया है। सभी scenes की हिंदी आवाज़ बनाएँ दबाएँ।';
};
const quick=root.querySelector('.video-frequent-actions');if(quick)quick.after(box);else root.prepend(box);
})();