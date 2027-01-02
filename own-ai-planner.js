(()=>{'use strict';
// Local, ephemeral demonstration only. No account, network, storage, checkout,
// provider, real entitlement or balance integration is used here.
const $=id=>document.getElementById(id);
const kinds={poster:'इमेज',audio:'आवाज़',video:'वीडियो'};
const fields=['demoKind','demoUnits','demoCost','demoMargin'];
const controls=['demoReserve','demoSuccess','demoFailure','demoUnknown','demoReset'];
if(![...fields,...controls,'demoProvider','demoQuote','demoGross','demoAvailable','demoHeld','demoSpent','demoStatus','demoLedger'].every(id=>$(id)))return;
const START=10000, MAX_RECORDS=30;
let available=START,held=0,spent=0,job=null;
const money=p=>'₹'+(p/100).toFixed(2);
const note=s=>{$('demoStatus').textContent=s;};
function quote(){
 const kind=$('demoKind').value,units=Number($('demoUnits').value),margin=Number($('demoMargin').value);
 const costText=$('demoCost').value.trim();
 // Convert decimal input to integer paise exactly, without float rounding.
 if(!Object.prototype.hasOwnProperty.call(kinds,kind)||!Number.isInteger(units)||units<1||units>60||!Number.isInteger(margin)||margin<25||margin>75||!/^\d{1,4}(?:\.\d{1,2})?$/.test(costText))return null;
 const [whole,decimal='']=costText.split('.');
 const unit=Number(whole)*100+Number(decimal.padEnd(2,'0'));
 if(unit<1||unit>500000)return null;
 const provider=unit*units;
 const charge=Math.ceil(provider*100/(100-margin));
 return {kind,units,provider,charge,margin};
}
function record(text){
 const li=document.createElement('li');li.textContent='डेमो · '+text;
 const ledger=$('demoLedger');ledger.prepend(li);
 while(ledger.children.length>MAX_RECORDS)ledger.lastElementChild.remove();
}
function render(){
 const q=quote();
 for(const [id,v] of [['demoProvider',q?.provider],['demoQuote',q?.charge],['demoGross',q?q.charge-q.provider:null]])$(id).textContent=v==null?'—':money(v);
 $('demoAvailable').textContent=money(available);$('demoHeld').textContent=money(held);$('demoSpent').textContent=money(spent);
 for(const id of fields)$(id).disabled=!!job;
 $('demoReserve').disabled=!!job||!q||q.charge>available;
 $('demoSuccess').disabled=$('demoFailure').disabled=!job;
 $('demoUnknown').disabled=!job||job.state==='unknown';
 $('demoSuccess').textContent=job?.state==='unknown'?'डेमो जाँच: सफल मिला':'डेमो सफल';
 $('demoFailure').textContent=job?.state==='unknown'?'डेमो जाँच: असफल मिला':'डेमो विफल';
 $('demoReset').disabled=false;
}
function reprice(){
 if(job)return;
 const q=quote();
 note(!q?'सही unit, लागत और margin भरें।':q.charge>available?'काल्पनिक बैलेंस कम है। Units घटाएँ या डेमो रीसेट करें।':'उदाहरण कीमत '+money(q.charge)+'। डेमो काम शुरू करने पर केवल काल्पनिक राशि रिज़र्व होगी।');
 render();
}
function reserve(){
 const q=quote();if(job||!q||q.charge>available){reprice();return;}
 job={...q,state:'reserved'};available-=q.charge;held=q.charge;
 record(kinds[q.kind]+' · '+q.units+' unit · रिज़र्व '+money(q.charge));
 note('काल्पनिक राशि रिज़र्व हुई। परिणाम चुनें; कोई वास्तविक काम या पैसा नहीं भेजा गया।');render();
}
function settle(success){
 if(!job)return;
 const q=job;job=null;held=0;
 if(success){spent+=q.charge;record('सफल · काल्पनिक शुल्क '+money(q.charge));note('डेमो सफल: केवल रिज़र्व काल्पनिक शुल्क खर्च में गया।');}
 else{available+=q.charge;record('विफल · काल्पनिक राशि लौटी '+money(q.charge));note('डेमो विफल: रिज़र्व राशि वापस काल्पनिक बैलेंस में गई। यह बैंक रिफंड नहीं है।');}
 render();
}
function unknown(){
 if(!job||job.state==='unknown')return;
 job.state='unknown';record('अनिश्चित परिणाम · रिज़र्व '+money(held)+' कायम');
 note('स्थिति अज्ञात। नया काम या स्वतः retry नहीं; रिज़र्व जाँच होने तक कायम है। डेमो जाँच का परिणाम चुनें।');render();
}
function reset(){
 available=START;held=0;spent=0;job=null;
 $('demoKind').value='poster';$('demoUnits').value='1';$('demoCost').value='2.00';$('demoMargin').value='30';
 $('demoLedger').replaceChildren();record('काल्पनिक शुरुआती क्रेडिट '+money(START));reprice();
}
for(const id of fields)$(id).addEventListener('input',reprice);
$('demoReserve').addEventListener('click',reserve);
$('demoSuccess').addEventListener('click',()=>settle(true));
$('demoFailure').addEventListener('click',()=>settle(false));
$('demoUnknown').addEventListener('click',unknown);
$('demoReset').addEventListener('click',reset);
reset();
})();
