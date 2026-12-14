const stage=document.querySelector('#stage'),
      layers=document.querySelector('#layers');

let selected=null,z=1,history=[],redo=[];

// Keep small visual dots with finger-sized hit areas at every canvas zoom.
const resizeCSS=document.createElement('style');
resizeCSS.textContent=`#stage .element>.handle{width:var(--resize-hit,14px)!important;height:var(--resize-hit,14px)!important;margin:0!important;transform:translate(-50%,-50%);border:0!important;background:transparent!important;z-index:30;touch-action:none}#stage .element>.handle::after{content:'';position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:var(--resize-dot,10px);height:var(--resize-dot,10px);border:var(--resize-border,2px) solid #6d28d9;border-radius:50%;background:#fff;box-sizing:border-box;pointer-events:none}#stage .handle.nw{left:0;top:0;right:auto;bottom:auto}#stage .handle.n{left:50%;top:0;right:auto;bottom:auto}#stage .handle.ne{left:100%;top:0;right:auto;bottom:auto}#stage .handle.e{left:100%;top:50%;right:auto;bottom:auto}#stage .handle.se{left:100%;top:100%;right:auto;bottom:auto}#stage .handle.s{left:50%;top:100%;right:auto;bottom:auto}#stage .handle.sw{left:0;top:100%;right:auto;bottom:auto}#stage .handle.w{left:0;top:50%;right:auto;bottom:auto}#stage .handle:before{display:none!important}#stage .inline-text-input{z-index:10!important}@media(pointer:coarse){#stage .element>.handle.n,#stage .element>.handle.s,#stage .element>.handle.e,#stage .element>.handle.w{display:none!important}}`;
document.head.append(resizeCSS);
// Fit the actual wrapped text, excluding the editor handles from measurement.
const compactCanvas=matchMedia('(max-width: 900px), (pointer: coarse)');
const measureLayer=document.createElement('div');
measureLayer.setAttribute('aria-hidden','true');
measureLayer.style.cssText='position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;z-index:-1;box-sizing:content-box;padding:0;border:0;margin:0;min-height:0;height:auto;max-width:none;white-space:pre-wrap;overflow-wrap:normal;word-break:normal;contain:layout style;transform:none';
document.body.append(measureLayer);
const lastLayerFit=new WeakMap(),frameMasks=new WeakMap();
function fitMobileLayer(el){
  if(el===framedLayer){if(el.classList.contains('selected')&&selectionKey(el)===frameKey)return;clearFocusFrame();}
  if(!compactCanvas.matches||!el.isConnected||!el.offsetWidth||!el.offsetHeight)return;
  const photo=el.querySelector(':scope > img');
  if(photo){
    // A mask stays on the image only. Crop paths and selection handles remain independent.
    const z=Number(el.dataset.imgZoom)||1,x=Number(el.dataset.imgX)||0,y=Number(el.dataset.imgY)||0;
    if((z!==1||x||y)&&z>0){
      const w=photo.offsetWidth,h=photo.offsetHeight;
      if(!w||!h)return;
      const mask='linear-gradient(black,black) '+((w-w/z)/2-x/z)+'px '+((h-h/z)/2-y/z)+'px / '+w/z+'px '+h/z+'px no-repeat';
      if(frameMasks.get(photo)!==mask){frameMasks.set(photo,mask);photo.style.setProperty('--studio-frame',mask);}
    }else if(photo.style.getPropertyValue('--studio-frame')){frameMasks.delete(photo);photo.style.removeProperty('--studio-frame');}
    return;
  }
  if(!el.classList.contains('text')||!el.dataset.text||el.isContentEditable||el.querySelector('textarea,input,[contenteditable=true]'))return;
  const cs=getComputedStyle(el),num=v=>parseFloat(v)||0;
  const width=el.clientWidth-num(cs.paddingLeft)-num(cs.paddingRight);
  const height=el.clientHeight-num(cs.paddingTop)-num(cs.paddingBottom);
  if(width<1||height<1||!el.style.height||el.style.height==='auto')return;
  const size=num(cs.fontSize);
  const signature=[width,height,cs.fontFamily,cs.fontWeight,cs.fontStyle,cs.letterSpacing,cs.textTransform,cs.lineHeight,el.dataset.text,size].join('|');
  if(lastLayerFit.get(el)===signature)return;
  lastLayerFit.set(el,signature);
  const spacing=num(cs.lineHeight)/size||1.2;
  const m=measureLayer;
  m.textContent=el.dataset.text;
  Object.assign(m.style,{width:width+'px',fontFamily:cs.fontFamily,fontWeight:cs.fontWeight,fontStyle:cs.fontStyle,letterSpacing:cs.letterSpacing,wordSpacing:cs.wordSpacing,textTransform:cs.textTransform,lineHeight:String(spacing)});
  function fits(n){
    m.style.fontSize=n+'px';
    return m.scrollWidth<=width && m.getBoundingClientRect().height<=height+.1;
  }
  if(fits(size))return;
  let lo=0,hi=size;
  for(let k=0;k<11;k++){const n=(lo+hi)/2;if(fits(n))lo=n;else hi=n;}
  const next=Math.max(1,Math.floor(lo*10)/10);
  if(next>=size)return;
  if(el.style.lineHeight.endsWith('px'))el.style.lineHeight=String(spacing);
  el.style.fontSize=next+'px';
  if(el.classList.contains('selected')){
    const slider=document.getElementById('fontSize');
    if(slider&&document.activeElement!==slider)slider.value=Math.round(next);
  }
}
const fitQueue=new Set();
let fitFrame=0;
function queueFit(el){
  if(!el||!compactCanvas.matches)return;
  fitQueue.add(el);
  if(!fitFrame)fitFrame=requestAnimationFrame(()=>{
    fitFrame=0;
    const batch=Array.from(fitQueue);fitQueue.clear();
    batch.forEach(fitMobileLayer);
  });
}
function refitStage(){
  stage.querySelectorAll('.element').forEach(el=>{lastLayerFit.delete(el);queueFit(el);});
}
new MutationObserver(records=>{
  if(!compactCanvas.matches)return;
  for(const r of records){
    if(r.target===stage){
      for(const n of r.addedNodes)if(n.nodeType===1&&n.matches('.element'))queueFit(n);
    }else queueFit(r.target.closest('.element'));
  }
}).observe(stage,{subtree:true,childList:true,attributes:true,attributeFilter:['style','data-text','data-img-zoom','data-img-x','data-img-y']});
document.fonts?.addEventListener('loadingdone',refitStage);
compactCanvas.addEventListener('change',refitStage);
stage.addEventListener('load',e=>queueFit(e.target.closest('.element')),true);
refitStage();
resizeCSS.textContent+=`@media(max-width:600px){
 body.studio-mobile-layout #studioMobilePageNav.has-creative-library>:is(button,a)::before{font:bold clamp(10px,3vw,13px)/1.15 system-ui!important;white-space:nowrap}
 #studioMobilePageNav #studioMobileTemplates::before{content:"डिज़ाइन"!important}
 #studioMobilePageNav #studioCreativeOpen::before{content:"तत्व"!important}
 #studioMobilePageNav #studioMobileCreate::before{content:"बनाएँ"!important}
 #studioMobilePageNav.has-creative-library>a::before{content:"Video"!important}
}

@media(max-width:900px),(pointer:coarse){
 #stage .element>img{display:block;max-width:100%;max-height:100%;-webkit-mask:var(--studio-frame,none);mask:var(--studio-frame,none)}
 #stage .element.text{overflow-wrap:anywhere;-webkit-text-size-adjust:100%;text-size-adjust:100%}
 #stage .element>.handle:is(.nw,.ne,.sw,.se){width:min(var(--resize-hit),40%)!important;height:min(var(--resize-hit),40%)!important;transform:none!important}
 #stage .element>.handle:is(.nw,.sw){left:0!important;right:auto!important}
 #stage .element>.handle:is(.ne,.se){right:0!important;left:auto!important}
 #stage .element>.handle:is(.nw,.ne){top:0!important;bottom:auto!important}
 #stage .element>.handle:is(.sw,.se){bottom:0!important;top:auto!important}
 #stage .element>.handle:is(.nw,.ne,.sw,.se)::after{transform:none!important;width:min(var(--resize-dot),95%)!important;height:min(var(--resize-dot),95%)!important}
 #stage .element>.handle:is(.nw,.sw)::after{left:0!important}
 #stage .element>.handle:is(.ne,.se)::after{left:auto!important;right:0!important}
 #stage .element>.handle:is(.nw,.ne)::after{top:0!important}
 #stage .element>.handle:is(.sw,.se)::after{top:auto!important;bottom:0!important}
}`;

function updateResizeTargets(el){
  const scale=Math.max(.1,stage.getBoundingClientRect().width/stage.offsetWidth||1),touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
  for(const handle of el.querySelectorAll('.handle')){if(touch&&handle.dataset.dir?.length===1)handle.style.setProperty('display','none','important');else handle.style.removeProperty('display');}
  for(const [name,value] of [['--resize-hit',(touch?36:16)/scale+'px'],['--resize-dot',10/scale+'px'],['--resize-border',1.5/scale+'px']])if(el.style.getPropertyValue(name)!==value)el.style.setProperty(name,value);
}
let resizeTargetFrame;
function refreshResizeTargets(){cancelAnimationFrame(resizeTargetFrame);resizeTargetFrame=requestAnimationFrame(()=>stage.querySelectorAll('.element').forEach(updateResizeTargets));}
const resizeTargetObserver=new MutationObserver(refreshResizeTargets);
resizeTargetObserver.observe(stage,{attributes:true,attributeFilter:['style']});
for(const container of new Set([stage.parentElement,document.getElementById('stageWrap')]))if(container)resizeTargetObserver.observe(container,{attributes:true,attributeFilter:['style']});
addEventListener('resize',refreshResizeTargets);

const $=s=>document.querySelector(s);

function snap(){
  history.push(window.APANAM_PROJECT?.snapshot?.()||stage.innerHTML);
  if(history.length>40) history.shift();
  redo=[];
}
window.APANAM_EDITOR_SNAP=snap;

function cleanHandles(el){
  el.querySelectorAll('.handle,.rotateHandle,.resize').forEach(x=>x.remove());
}

function addHandles(el){
  cleanHandles(el);

  ['nw','n','ne','e','se','s','sw','w'].forEach(d=>{
    let h=document.createElement('i');
    h.className='handle '+d;
    h.dataset.dir=d;
    el.appendChild(h);
  });

  let r=document.createElement('i');
  r.className='rotateHandle';
  el.appendChild(r);
}

// Trim excess space only in the mobile selection. Never serialize the preview.
const focusFrame=document.createElement('style');
document.head.append(focusFrame);
let framedLayer=null,frameShift=0,frameKey='';
function selectionKey(el){return [el.dataset.text,el.style.font,el.style.fontSize,el.style.fontFamily,el.style.fontWeight,el.style.lineHeight,el.style.textAlign,el.style.width,el.style.height,el.style.transform].join('|');}
function clearFocusFrame(){
  if(framedLayer)focusFrame.textContent='';
  framedLayer=null;frameShift=0;
}
function focusMobileText(el){
  clearFocusFrame();
  if((el&&el.dataset.manualBox===el.style.width+'|'+el.style.height)||!compactCanvas.matches||!el?.matches('.element.text')||!el.dataset.text||
     el.dataset.locked==='1'||el.querySelector('input,textarea,img')||!el.offsetWidth)return;
  const s=getComputedStyle(el),px=v=>parseFloat(v)||0;
  if(s.transform!=='none'||s.backgroundColor!=='rgba(0, 0, 0, 0)'||
     s.backgroundImage!=='none'||s.display!=='block'||px(s.marginLeft))return;
  const node=[...el.childNodes].find(n=>n.nodeType===3&&n.nodeValue.trim());
  if(!node||node.nodeValue!==el.dataset.text)return;
  const scale=stage.getBoundingClientRect().width/stage.offsetWidth;
  if(!scale)return;
  const range=document.createRange();range.selectNodeContents(node);
  const lines=Array.from(range.getClientRects()).filter(r=>r.width>0);
  if(!lines.length)return;
  const w=el.offsetWidth,h=el.offsetHeight;
  const line=px(s.lineHeight)||px(s.fontSize)*1.25;
  const horizontal=w-el.clientWidth+px(s.paddingLeft)+px(s.paddingRight);
  const vertical=h-el.clientHeight+px(s.paddingTop)+px(s.paddingBottom);
  const required=Math.ceil(lines.length*line+vertical+2);
  const height=h>required+Math.max(10,line*.42)?Math.min(h,Math.max(required,25)):h;
  const wanted=Math.ceil(Math.max(...lines.map(r=>r.width))/scale+horizontal+6);
  const width=lines.length===1&&w>wanted+20&&wanted<w*.78?Math.min(w,Math.max(38,wanted)):w;
  if(width===w&&height===h)return;
  frameShift=s.textAlign==='center'?(w-width)/2:['right','end'].includes(s.textAlign)?w-width:0;
  framedLayer=el;frameKey=selectionKey(el);
  focusFrame.textContent='@media(max-width:900px),(pointer:coarse){#stage .element.text.selected:not(:has(textarea,input)){width:'+width+'px!important;height:'+height+'px!important;margin-left:'+frameShift+'px!important}}';
  if(range.getClientRects().length>lines.length||el.scrollHeight>el.clientHeight+2&&el.clientHeight<required-3)clearFocusFrame();
}
compactCanvas.addEventListener('change',clearFocusFrame);

function bindPhoneNav(){
 const nav=document.getElementById('studioMobilePageNav');
 if(!nav)return;
 const small=matchMedia('(max-width:600px)');
 const saved=new Map();
 function apply(el,rules){
   if(!saved.has(el))saved.set(el,new Map());
   const old=saved.get(el);
   for(const [key,value] of Object.entries(rules)){
     if(!old.has(key))old.set(key,[el.style.getPropertyValue(key),el.style.getPropertyPriority(key)]);
     el.style.setProperty(key,value,'important');
   }
 }
 function layout(){
   if(!small.matches){
     for(const [el,old] of saved)for(const [key,args] of old)el.style.setProperty(key,...args);
     saved.clear();return;
   }
   apply(nav,{display:'grid','grid-template-columns':'repeat('+nav.children.length+',minmax(0,1fr))',gap:'1px',padding:'0','box-sizing':'border-box','align-items':'center'});
   for(const item of nav.children){
     if(!item.hasAttribute('aria-label'))item.setAttribute('aria-label',item.textContent.trim());
     apply(item,{display:'flex','box-sizing':'border-box','min-width':'0',width:'100%',margin:'0',padding:'0','font-size':'0','justify-content':'center','align-items':'center','min-height':'40px',overflow:'hidden'});
   }
 }
 new MutationObserver(layout).observe(nav,{childList:true});
 small.addEventListener('change',layout);layout();
}
addEventListener('load',bindPhoneNav);

function mountCompactControls(){
  const row=document.querySelector('#studioSelectionBar>div:first-child'),arrows=document.getElementById('studioMobileNudge');
  if(!row||!arrows||document.getElementById('studioNudgeToggle'))return;
  const button=document.createElement('button');
  button.id='studioNudgeToggle';button.type='button';
  button.setAttribute('aria-controls','studioMobileNudge');
  let folded=matchMedia('(max-width:900px) and (max-height:800px)').matches;
  function display(){
    document.body.classList.toggle('studio-nudge-folded',folded);
    if(folded)arrows.style.setProperty('display','none','important');else arrows.style.removeProperty('display');
    button.setAttribute('aria-expanded',String(!folded));
    button.textContent=folded?'तीर दिखाएँ':'तीर छिपाएँ';
  }
  button.onclick=()=>{folded=!folded;display();window.dispatchEvent(new Event('resize'));};
  row.append(button);display();
}
addEventListener('load',mountCompactControls);
document.addEventListener('DOMContentLoaded',mountCompactControls);
resizeCSS.textContent+=`
@media(max-width:900px),(pointer:coarse){
#stage .element.selected>.handle:is(.nw,.ne,.sw,.se)::before{display:block!important;content:"";position:absolute;pointer-events:auto;touch-action:none;width:var(--resize-hit);height:var(--resize-hit)}
#stage .element.selected>.handle:is(.ne,.se)::before{left:0;right:auto}
#stage .element.selected>.handle:is(.nw,.sw)::before{right:0;left:auto}
#stage .element.selected>.handle:is(.sw,.se)::before{top:0;bottom:auto}
#stage .element.selected>.handle:is(.nw,.ne)::before{bottom:0;top:auto}
}
#studioNudgeToggle{display:none!important}
@media(max-width:900px){
body.studio-mobile-layout.studio-home-dismissed .workspace #studioSelectionBar{padding:2px 4px!important;gap:2px!important}
body.studio-mobile-layout.studio-home-dismissed #studioSelectionBar>div:first-child{min-width:0;align-items:center!important;flex-wrap:nowrap!important}
body.studio-mobile-layout #studioSelectionBar>div:first-child small{display:none!important}
body.studio-mobile-layout #studioSelectionName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
body.studio-mobile-layout.studio-home-dismissed #studioSelectionBar #studioNudgeToggle{display:block!important;flex:0 0 auto!important;min-height:29px!important;height:29px!important;min-width:0!important;width:auto!important;margin:0 0 0 auto!important;padding:0 7px!important;font-size:12px!important;line-height:1.2!important}
body.studio-mobile-layout.studio-home-dismissed.studio-nudge-folded #studioMobileNudge:not([hidden]){display:none!important}
body.studio-mobile-layout.studio-home-dismissed .workspace:has(#studioSelectionBar){gap:2px!important;padding-block:3px!important}
}`;

function select(el){
  clearFocusFrame();

  document.querySelectorAll('.element')
    .forEach(x=>x.classList.remove('selected'));

  selected=el;

  if(el){

    el.classList.add('selected');
    fitMobileLayer(el);
    focusMobileText(el);
    updateResizeTargets(el);

    if($('#textValue'))
      $('#textValue').value=el.dataset.text||'';

    if($('#fontSize'))
      $('#fontSize').value=parseInt(el.style.fontSize)||42;

    if($('#opacity'))
      $('#opacity').value=
        Math.round((parseFloat(el.style.opacity)||1)*100);

    if($('#rotate'))
      $('#rotate').value=
        parseFloat(el.dataset.rotate)||0;

    let c=el.dataset.shape
      ?el.style.backgroundColor
      :el.style.color;

    if($('#color'))
      $('#color').value=rgbHex(c)||'#111111';
  }

  renderLayers();
}

function rgbHex(c){

  if(!c || c[0]==='#') return c;

  let m=c.match(/\d+/g);

  return m
    ?'#'+m.slice(0,3)
      .map(x=>(+x).toString(16).padStart(2,'0'))
      .join('')
    :'';
}

function add(type,src){

  snap();

  let el=document.createElement('div');

  el.className='element';

  el.style.left='80px';
  el.style.top='80px';
  el.style.zIndex=++z;

  el.dataset.rotate='0';

  if(type==='image'){

    el.style.width='220px';
    el.style.height='180px';

    el.dataset.kind='image';

    el.innerHTML=
      `<img src="${src}" style="object-fit:contain">`;

  }else if(type==='rect'||type==='circle'){

    el.dataset.shape=type;

    el.style.width='180px';

    el.style.height=
      type==='circle'
        ?'180px'
        :'110px';

    el.style.background='#6d28d9';

    if(type==='circle')
      el.style.borderRadius='50%';

  }else{

    let map={
      text:'आपका टेक्स्ट',
      logo:'APANAM',
      phone:'+91 98765 43210',
      social:'@apanam'
    };

    el.classList.add('text');

    el.dataset.text=map[type];

    el.textContent=map[type];

    el.style.fontSize=
      type==='logo'
        ?'54px'
        :'42px';

    el.style.fontWeight=
      type==='logo'
        ?'800'
        :'600';

    if(type==='logo')
      el.classList.add('brand');
  }

  addHandles(el);

  stage.appendChild(el);

  wire(el);

  select(el);
}

function wire(el){

  addHandles(el);
  updateResizeTargets(el);

  el.style.pointerEvents='auto';
  el.style.touchAction='none';
  el.style.userSelect='none';

  el.onclick=e=>{

    if(
      e.target.classList.contains('handle')||
      e.target.classList.contains('rotateHandle')
    ) return;

    e.stopPropagation();

    select(el);
  };

  el.onpointerdown=e=>{

    if(
      e.target.classList.contains('handle')||
      e.target.classList.contains('rotateHandle')||
      e.target.closest('.inline-text-input')||
      el.dataset.locked==='1'
    ) return;

    e.stopPropagation();
    e.preventDefault();

    select(el);

    let sx=e.clientX,
        sy=e.clientY,
        l=parseFloat(getComputedStyle(el).left)||0,
        t=parseFloat(getComputedStyle(el).top)||0,
        originalLeft=el.style.left,originalTop=el.style.top,
        id=e.pointerId;

    const bounds=stage.getBoundingClientRect(),fx=stage.offsetWidth/bounds.width,fy=stage.offsetHeight/bounds.height;let moved=false;

    try{
      el.setPointerCapture(id);
    }catch(_){}

    function mv(ev){

      if(ev.pointerId!==id) return;

      if(!moved){if(Math.hypot(ev.clientX-sx,ev.clientY-sy)<2)return;el.style.left=originalLeft;el.style.top=originalTop;snap();moved=true;}
      el.style.left=
        l+(ev.clientX-sx)*fx+'px';

      el.style.top=
        t+(ev.clientY-sy)*fy+'px';
    }

    function up(ev){

      if(ev.pointerId!==id) return;

      el.removeEventListener('pointermove',mv);
      el.removeEventListener('pointerup',up);
      el.removeEventListener('pointercancel',up);

      try{
        el.releasePointerCapture(id);
      }catch(_){}
      if(moved){if(el.dataset.text!=null)el.dataset.manualBox=el.style.width+'|'+el.style.height;fitMobileLayer(el);window.APANAM_PROJECT?.save();}
    }

    el.addEventListener('pointermove',mv);
    el.addEventListener('pointerup',up);
    el.addEventListener('pointercancel',up);
  };

  el.querySelectorAll('.handle').forEach(h=>{
    h.onmousedown=null;
    h.onpointerdown=e=>{
      if(e.button!==0||e.isPrimary===false||el.dataset.locked==='1')return;
      e.stopPropagation();e.preventDefault();el.querySelector('.inline-text-input')?.blur();select(el);
      const id=e.pointerId,d=h.dataset.dir,sx=e.clientX,sy=e.clientY,
        L=(parseFloat(el.style.left)||0)+(el===framedLayer?frameShift:0),T=parseFloat(el.style.top)||0,W=el.offsetWidth,H=el.offsetHeight,
        box=stage.getBoundingClientRect(),fx=stage.offsetWidth/box.width,fy=stage.offsetHeight/box.height,fontSize=parseFloat(getComputedStyle(el).fontSize)||16;
      let moved=false;try{h.setPointerCapture(id)}catch(_){}
      function mv(ev){if(ev.pointerId!==id)return;ev.preventDefault();const dx=(ev.clientX-sx)*fx,dy=(ev.clientY-sy)*fy;
        if(!moved){if(Math.hypot(dx,dy)<2)return;snap();clearFocusFrame();moved=true;}
        let nW=W,nH=H,nL=L,nT=T;
        if(d.includes('e'))nW=Math.max(30,W+dx);if(d.includes('s'))nH=Math.max(25,H+dy);
        if(d.includes('w')){nW=Math.max(30,W-dx);nL=L+W-nW;}if(d.includes('n')){nH=Math.max(25,H-dy);nT=T+H-nH;}
        Object.assign(el.style,{left:nL+'px',top:nT+'px',width:nW+'px',height:nH+'px'});if(d.length===2&&el.dataset.text!=null)el.style.fontSize=Math.max(8,fontSize*(Math.sqrt(nW*nH/(W*H))))+'px';
      }
      function up(ev){if(ev.pointerId!==id)return;removeEventListener('pointermove',mv);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
        try{h.releasePointerCapture(id)}catch(_){}if(moved)window.APANAM_PROJECT?.save();
      }
      addEventListener('pointermove',mv,{passive:false});addEventListener('pointerup',up);addEventListener('pointercancel',up);
    };
  });

  el.querySelector('.rotateHandle').onmousedown=e=>{

    e.stopPropagation();

    if(el.dataset.locked==='1') return;

    select(el);

    snap();

    function mv(ev){

      let r=el.getBoundingClientRect();

      let cx=r.left+r.width/2,
          cy=r.top+r.height/2;

      let a=
        Math.atan2(
          ev.clientY-cy,
          ev.clientX-cx
        )*180/Math.PI+90;

      el.dataset.rotate=Math.round(a);

      el.style.transform=`rotate(${a}deg)`;

      if($('#rotate'))
        $('#rotate').value=
          Math.max(
            -180,
            Math.min(
              180,
              Math.round(a)
            )
          );
    }

    function up(){

      removeEventListener('mousemove',mv);
      removeEventListener('mouseup',up);
    }

    addEventListener('mousemove',mv);
    addEventListener('mouseup',up);
  };

  el.ondblclick=e=>{e.stopPropagation();window.APANAM_EDIT_TEXT?.(el);};

}

window.APANAM_EDIT_TEXT=function(el){
  if(!el||el.dataset.text==null||el.dataset.locked==='1'||el.querySelector('.inline-text-input'))return;
  snap();const initial=el.dataset.text,editor=document.createElement('textarea');editor.className='inline-text-input';editor.setAttribute('data-html2canvas-ignore','true');editor.setAttribute('aria-label','Canvas पर text लिखें');editor.value=initial;
  const style=getComputedStyle(el);Object.assign(editor.style,{position:'absolute',inset:'0',width:'100%',height:'100%',minHeight:'1.2em',boxSizing:'border-box',margin:'0',padding:'0',font:style.font,color:style.color,lineHeight:style.lineHeight,background:'transparent',border:'1px solid #7c3aed',outline:'none',resize:'none',zIndex:'2147483647',overflow:'auto',whiteSpace:'pre-wrap'});
  const update=()=>{el.dataset.text=editor.value;let node=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE);if(node)node.nodeValue=editor.value;};editor.oninput=update;editor.addEventListener('pointerdown',e=>e.stopPropagation());editor.onclick=e=>e.stopPropagation();editor.ondblclick=e=>e.stopPropagation();editor.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){editor.value=initial;update();editor.blur();}else if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();editor.blur();}};editor.onblur=()=>{update();editor.remove();window.APANAM_PROJECT?.save();renderLayers();};el.append(editor);editor.focus({preventScroll:true});editor.select();
};

function renderLayers(){

  layers.innerHTML='';

  [...stage.querySelectorAll('.element')]
    .reverse()
    .forEach(el=>{

      let row=document.createElement('div');

      row.className='layerRow';

      let b=document.createElement('button');

      b.textContent=
        el.dataset.text||
        (
          el.dataset.shape==='circle'
            ?'Circle'
            :el.dataset.shape==='rect'
              ?'Rectangle'
              :'Image'
        );

      b.onclick=()=>select(el);

      let lock=document.createElement('button');

      lock.textContent=
        el.dataset.locked==='1'
          ?'🔒'
          :'🔓';

      lock.onclick=()=>{

        el.dataset.locked=
          el.dataset.locked==='1'
            ?'0'
            :'1';

        el.classList.toggle(
          'locked',
          el.dataset.locked==='1'
        );

        renderLayers();
      };

      let eye=document.createElement('button');

      eye.textContent=
        el.dataset.hidden==='1'
          ?'🙈'
          :'👁';

      eye.onclick=()=>{

        el.dataset.hidden=
          el.dataset.hidden==='1'
            ?'0'
            :'1';

        el.style.visibility=
          el.dataset.hidden==='1'
            ?'hidden'
            :'visible';

        renderLayers();
      };

      row.append(b,lock,eye);

      layers.appendChild(row);
    });
}

document.querySelectorAll('[data-add]')
  .forEach(b=>{
    b.onclick=()=>add(b.dataset.add);
  });

function readImage(file,cb){

  if(!file) return;

  let r=new FileReader();

  r.onload=()=>cb(r.result);

  r.readAsDataURL(file);
}

if($('#imageUpload')){

  $('#imageUpload').onchange=e=>
    readImage(
      e.target.files[0],
      src=>add('image',src)
    );
}

if($('#replaceImage')){

  $('#replaceImage').onchange=e=>
    readImage(
      e.target.files[0],
      src=>{

        if(
          selected &&
          selected.querySelector('img')
        ){

          snap();

          selected.querySelector('img').src=src;
        }
      }
    );
}

if($('#fitImage')){

  $('#fitImage').onclick=()=>{

    if(
      selected &&
      selected.querySelector('img')
    ){

      selected.querySelector('img')
        .style.objectFit='contain';
    }
  };
}

if($('#fillImage')){

  $('#fillImage').onclick=()=>{

    if(
      selected &&
      selected.querySelector('img')
    ){

      selected.querySelector('img')
        .style.objectFit='cover';
    }
  };
}

if($('#bgColor')){

  $('#bgColor').oninput=e=>
    stage.style.backgroundColor=e.target.value;
}

if($('#textValue')){

  $('#textValue').oninput=e=>{

    if(
      selected &&
      selected.dataset.text!=null &&
      selected.dataset.locked!=='1'
    ){

      selected.dataset.text=e.target.value;

      let textNode=[...selected.childNodes]
        .find(n=>n.nodeType===Node.TEXT_NODE);

      if(textNode)
        textNode.nodeValue=e.target.value;

      renderLayers();
    }
  };
}

if($('#fontSize')){

  $('#fontSize').oninput=e=>{

    if(
      selected &&
      selected.dataset.locked!=='1'
    ){

      selected.style.fontSize=
        e.target.value+'px';
    }
  };
}

if($('#color')){

  $('#color').oninput=e=>{

    if(
      selected &&
      selected.dataset.locked!=='1'
    ){

      snap();

      if(selected.dataset.shape)
        selected.style.backgroundColor=e.target.value;
      else
        selected.style.setProperty(
          'color',
          e.target.value,
          'important'
        );
    }
  };
}

if($('#opacity')){

  $('#opacity').oninput=e=>{

    if(
      selected &&
      selected.dataset.locked!=='1'
    ){

      selected.style.opacity=
        e.target.value/100;
    }
  };
}

if($('#rotate')){

  $('#rotate').oninput=e=>{

    if(
      selected &&
      selected.dataset.locked!=='1'
    ){

      selected.dataset.rotate=e.target.value;

      selected.style.transform=
        `rotate(${e.target.value}deg)`;
    }
  };
}

if($('#bold')){

  $('#bold').onclick=()=>{

    if(
      selected &&
      selected.dataset.locked!=='1'
    ){

      selected.style.fontWeight=
        selected.style.fontWeight==='800'
          ?'400'
          :'800';
    }
  };
}

if($('#italic')){

  $('#italic').onclick=()=>{

    if(
      selected &&
      selected.dataset.locked!=='1'
    ){

      selected.style.fontStyle=
        selected.style.fontStyle==='italic'
          ?'normal'
          :'italic';
    }
  };
}

document.querySelectorAll('[data-align]')
  .forEach(b=>{

    b.onclick=()=>{

      if(
        !selected||
        selected.dataset.locked==='1'
      ) return;

      snap();

      let d=b.dataset.align;

      if(d==='left')
        selected.style.left='0px';

      if(d==='center')
        selected.style.left=
          (stage.clientWidth-selected.offsetWidth)/2+'px';

      if(d==='right')
        selected.style.left=
          stage.clientWidth-selected.offsetWidth+'px';

      if(d==='top')
        selected.style.top='0px';

      if(d==='middle')
        selected.style.top=
          (stage.clientHeight-selected.offsetHeight)/2+'px';

      if(d==='bottom')
        selected.style.top=
          stage.clientHeight-selected.offsetHeight+'px';
    };
  });

if($('#delete')){

  $('#delete').onclick=()=>{

    if(
      selected &&
      selected.dataset.locked!=='1'
    ){

      snap();

      selected.remove();

      select(null);
      window.APANAM_PROJECT?.save();
    }
  };
}

if($('#duplicate')){

  $('#duplicate').onclick=()=>{

    if(selected){

      snap();

      let n=selected.cloneNode(true);

      cleanHandles(n);

      addHandles(n);

      n.style.left=
        selected.offsetLeft+20+'px';

      n.style.top=
        selected.offsetTop+20+'px';

      n.style.zIndex=++z;

      stage.appendChild(n);

      wire(n);

      select(n);
    }
  };
}

if($('#front')){

  $('#front').onclick=()=>{

    if(selected)
      selected.style.zIndex=++z;
  };
}

if($('#back')){

  $('#back').onclick=()=>{

    if(selected)
      selected.style.zIndex=1;
  };
}

function size(w,h){

  if($('#cw')) $('#cw').value=w;
  if($('#ch')) $('#ch').value=h;

  stage.style.width=w/2+'px';
  stage.style.height=h/2+'px';
}

if($('#size')){

  $('#size').onchange=e=>
    size(
      ...e.target.value
        .split(',')
        .map(Number)
    );
}

if($('#applySize')){

  $('#applySize').onclick=()=>
    size(
      +$('#cw').value,
      +$('#ch').value
    );
}

window.APANAM_EDITOR_WIRE=wire;

function restore(html){

  if(typeof html==='object'&&html){
    const current=window.APANAM_PROJECT?.snapshot?.();
    if(current&&current.width===html.width&&current.height===html.height&&current.bgColor===html.bgColor&&current.bgImage===html.bgImage&&current.transparent===html.transparent)restore(html.html);
    else window.APANAM_PROJECT?.restore(html);
    select(null);
    window.APANAM_PROJECT?.save();
    return;
  }

  stage.innerHTML=html;
  stage.querySelectorAll('.ocr-editor-hits,.template-region-selector').forEach(node=>node.remove());

  [...stage.querySelectorAll('.element')]
    .forEach(wire);

  select(null);
}

if($('#undo')){

  $('#undo').onclick=()=>{

    if(history.length){

      redo.push(window.APANAM_PROJECT?.snapshot?.()||stage.innerHTML);

      restore(history.pop());
    }
  };
}

if($('#redo')){

  $('#redo').onclick=()=>{

    if(redo.length){

      history.push(window.APANAM_PROJECT?.snapshot?.()||stage.innerHTML);

      restore(redo.pop());
    }
  };
}

async function exportPNG(){

  select(null);

  let W=+$('#cw').value||1080,
      H=+$('#ch').value||1080,
      sw=stage.clientWidth,
      sh=stage.clientHeight,
      sx=W/sw,
      sy=H/sh,
      c=document.createElement('canvas');

  c.width=W;
  c.height=H;

  let ctx=c.getContext('2d');

  ctx.fillStyle=
    getComputedStyle(stage).backgroundColor||
    '#fff';

  ctx.fillRect(0,0,W,H);

  let els=[
    ...stage.querySelectorAll('.element')
  ]
  .filter(e=>e.dataset.hidden!=='1')
  .sort(
    (a,b)=>
      (+a.style.zIndex||0)-
      (+b.style.zIndex||0)
  );

  for(let el of els){

    ctx.save();

    ctx.globalAlpha=
      parseFloat(el.style.opacity)||1;

    let x=el.offsetLeft*sx,
        y=el.offsetTop*sy,
        w=el.offsetWidth*sx,
        h=el.offsetHeight*sy,
        r=(+el.dataset.rotate||0)
          *Math.PI/180;

    ctx.translate(
      x+w/2,
      y+h/2
    );

    ctx.rotate(r);

    if(el.dataset.shape){

      ctx.fillStyle=
        getComputedStyle(el)
          .backgroundColor;

      if(el.dataset.shape==='circle'){

        ctx.beginPath();

        ctx.ellipse(
          0,
          0,
          w/2,
          h/2,
          0,
          0,
          Math.PI*2
        );

        ctx.fill();

      }else{

        ctx.fillRect(
          -w/2,
          -h/2,
          w,
          h
        );
      }

    }else if(el.querySelector('img')){

      let im=el.querySelector('img');

      if(!im.complete)
        await new Promise(ok=>im.onload=ok);

      ctx.drawImage(
        im,
        -w/2,
        -h/2,
        w,
        h
      );

    }else{

      let cs=getComputedStyle(el),
          fs=(parseFloat(cs.fontSize)||42)*sx;

      ctx.fillStyle=cs.color||'#111';

      ctx.font=
        `${cs.fontStyle} ${cs.fontWeight} ${fs}px Arial`;

      ctx.textBaseline='top';

      (el.dataset.text||'')
        .split('\n')
        .forEach((t,i)=>{

          ctx.fillText(
            t,
            -w/2+5*sx,
            -h/2+5*sy+i*fs*1.2
          );
        });
    }

    ctx.restore();
  }

  let a=document.createElement('a');

  a.download=
    `APANAM-design-${W}x${H}.png`;

  a.href=c.toDataURL('image/png');

  a.click();
}

if($('#download'))
  $('#download').onclick=exportPNG;

stage.addEventListener('click',e=>{

  if(e.target===stage)
    select(null);
});

document.addEventListener('keydown',e=>{

  if(e.defaultPrevented||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;

  if(
    (e.key==='Delete'||e.key==='Backspace') &&
    selected &&
    !['INPUT','TEXTAREA','SELECT']
      .includes(document.activeElement.tagName)
  ){

    e.preventDefault();

    if($('#delete'))
      $('#delete').click();
  }

  if(
    (e.ctrlKey||e.metaKey) &&
    e.key.toLowerCase()==='d' &&
    selected
  ){

    e.preventDefault();

    if($('#duplicate'))
      $('#duplicate').click();
  }
});

size(1080,1080);

select(null);

history=[];


/* =========================================================
   ORIGINAL APANAM TEMPLATE / EDITOR SCRIPTS
   ========================================================= */

(()=>{
  const load=()=>{

    if(
      document.getElementById('originalTemplatesV1')||
      document.querySelector(
        'script[data-apanam-original-templates]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'original-templates-v1.js?v=20260927-greetings4';

    s.dataset.apanamOriginalTemplates='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,0);
})();


(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-apanam-original-layer-editor]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'original-template-layer-editor.js?v=52f51cff';

    s.dataset.apanamOriginalLayerEditor='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,100);
})();


(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-apanam-header-actions]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'header-edit-delete.js?v=3521d0c3';

    s.dataset.apanamHeaderActions='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,0);
})();


(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-apanam-upload-drag-fix]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'upload-drag-fix.js?v=f78f2c75';

    s.dataset.apanamUploadDragFix='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,0);
})();


(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-apanam-auto-edit-upload]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'auto-edit-upload.js?v=2521e1ca';

    s.dataset.apanamAutoEditUpload='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,0);
})();


(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-apanam-auto-poster-text]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'auto-poster-text-layers.js?v=627f13ca';

    s.dataset.apanamAutoPosterText='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,0);
})();


(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-apanam-all-original-layers]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'original-template-all-layers.js?v=4ad773cd';

    s.dataset.apanamAllOriginalLayers='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,150);
})();


(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-festival-pack10]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'festival-pack-10.js?v=20260927-rebuild';

    s.dataset.festivalPack10='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,320);
})();


/* APANAM E-COMMERCE PACK 18 V2 */

(()=>{
  const load=()=>{

    if(
      document.querySelector(
        'script[data-apanam-ecommerce-pack-18-v2]'
      )
    ) return;

    const s=document.createElement('script');

    s.src=
      'poster-editor-assets/ecommerce-template-pack-18-v2.js?v=20261023-square4';

    s.dataset.apanamEcommercePack18V2='1';

    document.body.appendChild(s);
  };

  if(document.readyState==='loading')
    document.addEventListener(
      'DOMContentLoaded',
      load,
      {once:true}
    );
  else
    setTimeout(load,500);
})();


/* =========================================================
   APANAM PHONETIC TYPING — FINAL
   Roman Hindi → हिन्दी
   Existing Phonetic input को ही use करेगा
   Existing "हिंदी में लगाएँ" button को use करेगा
   Selected canvas text में हिन्दी लगाएगा
   ========================================================= */

(()=>{
  if(window.__APANAM_PHONETIC_FINAL__)
    return;

  window.__APANAM_PHONETIC_FINAL__=true;


  /* =====================================================
     ROMAN → HINDI
     ===================================================== */

  const vowels={
    aa:'आ',
    ai:'ऐ',
    au:'औ',
    ee:'ई',
    ii:'ई',
    oo:'ऊ',
    uu:'ऊ',
    ri:'ऋ',

    a:'अ',
    i:'इ',
    u:'उ',
    e:'ए',
    o:'ओ'
  };


  const matra={
    a:'',
    aa:'ा',

    i:'ि',
    ee:'ी',
    ii:'ी',

    u:'ु',
    oo:'ू',
    uu:'ू',

    e:'े',
    ai:'ै',

    o:'ो',
    au:'ौ',

    ri:'ृ'
  };


  const consonants={
    ksh:'क्ष',
    chh:'छ',
    shr:'श्र',
    gya:'ज्ञ',
    tra:'त्र',

    kh:'ख',
    gh:'घ',
    jh:'झ',

    th:'थ',
    dh:'ध',

    ph:'फ',
    bh:'भ',

    sh:'श',
    ssh:'ष',

    kr:'क्र',
    tr:'त्र',
    dr:'द्र',
    pr:'प्र',
    br:'ब्र',
    gr:'ग्र',
    fr:'फ़्र',

    ch:'च',

    k:'क',
    g:'ग',
    c:'क',
    j:'ज',

    t:'त',
    d:'द',
    n:'न',

    p:'प',
    b:'ब',
    m:'म',

    y:'य',
    r:'र',
    l:'ल',

    v:'व',
    w:'व',

    s:'स',
    h:'ह',

    f:'फ़',
    z:'ज़',
    q:'क़',
    x:'क्स'
  };


  const vowelKeys=
    Object.keys(vowels)
      .sort((a,b)=>b.length-a.length);


  const consonantKeys=
    Object.keys(consonants)
      .sort((a,b)=>b.length-a.length);


  function getVowel(s,i){

    for(const v of vowelKeys){

      if(s.startsWith(v,i))
        return v;

    }

    return null;
  }


  function getConsonant(s,i){

    for(const c of consonantKeys){

      if(s.startsWith(c,i))
        return c;

    }

    return null;
  }


  function transliterateWord(word){

    if(!word)
      return '';

    const s=word.toLowerCase();

    let out='';
    let i=0;

    while(i<s.length){

      /* number */

      if(/[0-9]/.test(s[i])){

        out+=s[i];
        i++;

        continue;
      }


      /* punctuation */

      if(
        /[.,!?;:'"()\[\]{}\-_/+*=]/.test(s[i])
      ){

        out+=s[i];
        i++;

        continue;
      }


      /* consonant */

      const c=getConsonant(s,i);

      if(c){

        out+=consonants[c];

        i+=c.length;


        /*
          Consonant के बाद vowel
        */

        const v=getVowel(s,i);

        if(v){

          out+=matra[v];

          i+=v.length;

          continue;
        }


        /*
          अगला consonant है तो halant.
        */

        const nextC=
          getConsonant(s,i);

        if(nextC){

          /*
            पहले से बने conjunct को दोबारा
            halant नहीं देना.
          */

          if(
            ![
              'kr',
              'tr',
              'dr',
              'pr',
              'br',
              'gr',
              'fr'
            ].includes(c)
          ){

            out+='्';

          }
        }

        continue;
      }


      /* independent vowel */

      const v=getVowel(s,i);

      if(v){

        out+=vowels[v];

        i+=v.length;

        continue;
      }


      /* unknown */

      out+=s[i];

      i++;
    }


    /*
      आखिरी halant हटाएँ
    */

    out=
      out.replace(/्$/,'');

    return out;
  }


  function transliterate(text){

    if(!text)
      return '';

    return text
      .split(/(\s+)/)
      .map(part=>{

        if(/^\s+$/.test(part))
          return part;

        return transliterateWord(part);

      })
      .join('');
  }
  window.APANAM_TRANSLITERATE_HI=transliterate;


  /* =====================================================
     EXISTING PHONETIC INPUT ढूँढना
     ===================================================== */

  function findPhoneticInput(){

    const knownIds=[
      '#phoneticInput',
      '#phoneticText',
      '#hindiPhoneticInput',
      '#apanamPhoneticInput'
    ];


    for(const id of knownIds){

      const el=
        document.querySelector(id);

      if(el)
        return el;
    }


    /*
      केवल visible text input/textarea
      खोजें.
    */

    const inputs=[
      ...document.querySelectorAll(
        'input[type="text"], textarea'
      )
    ];


    for(const input of inputs){

      /*
        Popup/dialog के input को छोड़ें.
      */

      if(
        input.closest('[role="dialog"]') ||
        input.closest('.modal') ||
        input.closest('.popup')
      )
        continue;


      if(input.offsetParent===null)
        continue;


      const info=(
        (input.placeholder||'')+
        ' '+
        (input.getAttribute('aria-label')||'')+
        ' '+
        (input.className||'')
      ).toLowerCase();


      if(
        info.includes('phonetic') ||
        info.includes('aapka naam') ||
        info.includes('mera naam')
      ){

        return input;
      }
    }


    /*
      अगर Text panel में label "Phonetic Typing"
      है तो उसके पास का input खोजें.
    */

    const nodes=[
      ...document.querySelectorAll('*')
    ];


    for(const node of nodes){

      const txt=
        (node.textContent||'')
          .replace(/\s+/g,' ')
          .trim();


      if(
        txt.includes('Phonetic Typing')
      ){

        let parent=node;


        for(
          let level=0;
          level<5 && parent;
          level++
        ){

          const found=[
            ...parent.querySelectorAll(
              'input[type="text"], textarea'
            )
          ];


          for(const input of found){

            if(
              input.closest('[role="dialog"]') ||
              input.closest('.modal') ||
              input.closest('.popup')
            )
              continue;


            if(input.offsetParent!==null)
              return input;
          }


          parent=
            parent.parentElement;
        }
      }
    }


    return null;
  }


  /* =====================================================
     EXISTING HINDI BUTTON
     ===================================================== */

  function findHindiButton(){

    const buttons=[
      ...document.querySelectorAll('button')
    ];


    for(const button of buttons){

      if(button.offsetParent===null)
        continue;


      const txt=
        (button.textContent||'')
          .replace(/\s+/g,' ')
          .trim();


      if(
        txt.includes('हिंदी में लगाएँ') ||
        txt.includes('हिन्दी में लगाएँ') ||
        txt.toLowerCase()
          .includes('apply hindi')
      ){

        return button;
      }
    }


    return null;
  }


  /* =====================================================
     SELECTED CANVAS TEXT
     ===================================================== */

  function getSelectedElement(){

    /*
      Original editor का selected variable.
    */

    try{

      if(
        typeof selected!=='undefined' &&
        selected &&
        selected.classList &&
        selected.classList.contains('element')
      ){

        return selected;
      }

    }catch(_){}


    /*
      DOM fallback.
    */

    return document.querySelector(
      '#stage .element.selected'
    );
  }


  /* =====================================================
     HINDI APPLY
     ===================================================== */

  function applyHindi(text){

    if(!text)
      return;


    const el=
      getSelectedElement();


    if(
      !el ||
      !el.classList.contains('element')
    ){

      alert(
        'पहले Poster में Text select करें।'
      );

      return;
    }


    if(el.dataset.text==null){

      alert(
        'Selected element Text नहीं है।'
      );

      return;
    }


    if(el.dataset.locked==='1')
      return;


    /*
      Undo
    */

    if(typeof snap==='function')
      snap();


    /*
      Dataset update
    */

    el.dataset.text=text;


    /*
      केवल actual text node बदलें.
      Handles सुरक्षित रहेंगे.
    */

    let textNode=
      [...el.childNodes]
        .find(
          n=>n.nodeType===Node.TEXT_NODE
        );


    if(textNode){

      textNode.nodeValue=text;

    }else{

      el.insertBefore(
        document.createTextNode(text),
        el.firstChild
      );
    }


    /*
      Existing Text Value भी update.
    */

    const textValue=
      document.querySelector('#textValue');


    if(textValue){

      textValue.value=text;
    }


    /*
      Layers refresh
    */

    if(typeof renderLayers==='function')
      renderLayers();


    /*
      Selection वापस
    */

    if(typeof select==='function')
      select(el);


    console.log(
      'APANAM Hindi Applied:',
      text
    );
  }


  /* =====================================================
     CONNECT
     ===================================================== */

  function connect(){

    const input=
      findPhoneticInput();


    if(!input)
      return false;


    if(
      input.dataset.apanamPhoneticFinal==='1'
    )
      return true;


    input.dataset.apanamPhoneticFinal='1';


    /*
      Preview
    */

    let preview=
      document.getElementById(
        'apanamPhoneticPreviewFinal'
      );


    if(!preview){

      preview=
        document.createElement('div');

      preview.id=
        'apanamPhoneticPreviewFinal';

      preview.style.cssText=`
        margin-top:4px;
        font-size:12px;
        line-height:18px;
        color:#475569;
        min-height:18px;
      `;


      input.parentElement
        ?.appendChild(preview);
    }


    /* =================================================
       LIVE ROMAN → HINDI
       ================================================= */

    input.addEventListener(
      'input',
      ()=>{

        const roman=
          input.value||'';


        const hindi=
          transliterate(roman);


        input.dataset.hindi=
          hindi;


        preview.textContent=
          hindi||
          'Roman → हिन्दी';
      }
    );


    /* =================================================
       ENTER
       ================================================= */

    input.addEventListener(
      'keydown',
      e=>{

        if(e.key==='Enter'){

          e.preventDefault();


          const hindi=
            input.dataset.hindi||
            transliterate(
              input.value||''
            );


          applyHindi(hindi);
        }
      }
    );


    /* =================================================
       EXISTING HINDI BUTTON
       ================================================= */

    const button=
      findHindiButton();


    if(
      button &&
      button.dataset.apanamFinalButton!=='1'
    ){

      button.dataset.apanamFinalButton='1';


      button.addEventListener(
        'click',
        ()=>{

          const hindi=
            input.dataset.hindi||
            transliterate(
              input.value||''
            );


          /*
            Original button के बाद apply करें.
          */

          setTimeout(
            ()=>{
              applyHindi(hindi);
            },
            50
          );

        },
        false
      );
    }


    console.log(
      'APANAM Phonetic FINAL connected:',
      input
    );


    return true;
  }


  /* =====================================================
     WAIT FOR EDITOR
     ===================================================== */

  function start(){

    if(connect())
      return;


    let tries=0;


    const timer=
      setInterval(()=>{

        tries++;


        if(connect()){

          clearInterval(timer);

          return;
        }


        if(tries>=60){

          clearInterval(timer);

          console.warn(
            'APANAM Phonetic: input नहीं मिला'
          );
        }

      },500);
  }


  if(
    document.readyState==='loading'
  ){

    document.addEventListener(
      'DOMContentLoaded',
      ()=>{
        setTimeout(start,1000);
      },
      {once:true}
    );

  }else{

    setTimeout(start,1000);
  }


})();
