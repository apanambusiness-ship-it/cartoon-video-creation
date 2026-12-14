(()=>{
const api=window.APANAM_CLOUD,login=document.getElementById('memberLogin')||document.getElementById('studioCloudLogin');if(!api||!login)return;
const box=document.createElement('details');box.innerHTML='<summary>Password भूल गए / Email verify करें</summary><form class="profile-form"><label>पंजीकृत Email<input name="email" type="email" autocomplete="off" autocapitalize="none" spellcheck="false" required></label><button type="submit">OTP भेजें</button><label data-otp hidden>6-digit OTP<input name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"></label><button type="button" data-paste hidden>📋 OTP Paste करें</button><button type="button" data-verify hidden>OTP Verify करें</button><button type="button" data-resend>Verification email फिर भेजें</button></form><p role="status"></p>';
login.closest('.account-login-layout')?.after(box);if(!box.isConnected)login.after(box);
const help=box.querySelector('form'),message=box.querySelector('[role=status]'),resend=box.querySelector('[data-resend]'),otpWrap=box.querySelector('[data-otp]'),pasteOtp=box.querySelector('[data-paste]'),verify=box.querySelector('[data-verify]');let waiting=false;
const address=help.elements.email, code=help.elements.otp, sendButton=help.querySelector('[type=submit]');
const edit=document.createElement('button'),clock=document.createElement('p');
edit.type='button';edit.textContent='ईमेल बदलें';help.append(edit);
clock.setAttribute('role','timer');help.after(clock);
let reviewed='';
function cancelReview(){
  if(!reviewed)return;
  reviewed='';
  message.textContent='';
  draw();
}
address.addEventListener('input',cancelReview);
login.elements.email.addEventListener('input',cancelReview);
let target='',expires=0,retry=0,ticker;
function clearLoginError(){
  const notice=document.getElementById('memberStatus');
  if(notice && /Email या Password सही नहीं/.test(notice.textContent)) notice.textContent='';
}
function draw(){
  const now=Date.now(),wait=Math.max(0,Math.ceil((retry-now)/1000));
  const left=Math.max(0,Math.ceil((expires-now)/1000)),active=!!target && left>0;
  address.readOnly=waiting||!!target;
  edit.hidden=!target;edit.disabled=waiting;
  sendButton.disabled=waiting||wait>0;
  resend.disabled=waiting||wait>0||!!target;
  sendButton.textContent=wait?'दोबारा भेजें ('+wait+' सेकंड)':target?'नया OTP भेजें':reviewed?'हाँ, इसी पते पर OTP भेजें':'OTP भेजें';
  otpWrap.hidden=pasteOtp.hidden=verify.hidden=!target;
  code.disabled=pasteOtp.disabled=verify.disabled=waiting||!active;
  clock.textContent=!target?'':active?'OTP का समय लगभग '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'समय पूरा हुआ। नया OTP माँगें।';
  
  if(!wait&&!left){clearInterval(ticker);ticker=null;}
}
function refresh(){
  draw();
  if(!ticker && (expires>Date.now()||retry>Date.now()))ticker=setInterval(draw,500);
}
function resetCode(){
  target='';expires=0;code.value='';message.textContent='';refresh();
}
edit.onclick=()=>{if(!waiting){resetCode();address.focus();address.select();}};
function explain(err,checking){
  if(err.status===429)return 'बहुत अधिक अनुरोध हैं। कुछ देर बाद कोशिश करें।';
  if(!err.status)return 'सर्वर से जवाब नहीं मिला। इंटरनेट जाँचें और फिर कोशिश करें।';
  if(checking && [400,403,422].includes(err.status))return 'ईमेल और OTP का मिलान नहीं हुआ। इसी पते पर आया सबसे नया कोड जाँचें या ईमेल बदलें।';
  return 'अनुरोध पूरा नहीं हुआ। कुछ देर बाद फिर कोशिश करें।';
}
async function send(verifyEmail){
  if(waiting||Date.now()<retry||!address.reportValidity())return;
  const email=target||address.value.trim();
  clearLoginError();
  if(!verifyEmail&&!target&&(!reviewed||reviewed!==email)){
    reviewed=email;
    const other=login.elements.email.value.trim();
    const mismatch=other&&other.toLowerCase()!==email.toLowerCase();
    message.style.overflowWrap='anywhere';
    sendButton.before(message);
    message.textContent=(mismatch?'लॉगिन का ईमेल अलग है। ':'')+'पता जाँचें: '+email+' । सही है तो “हाँ, इसी पते पर OTP भेजें” दबाएँ। गलत हो तो ऊपर पता सुधारें।';
    draw();
    sendButton.focus();
    return;
  }
  reviewed='';
  help.after(message);
  waiting=true;draw();message.textContent='कृपया प्रतीक्षा करें…';
  try{
    if(verifyEmail){
      await api.resendVerification(email);
      message.textContent='ईमेल सत्यापन का अनुरोध पूरा हुआ। इनबॉक्स जाँचें।';
    }else{
      await api.resetPasswordEmail(email);
      target=email;address.value=email;code.value='';expires=Date.now()+600000;
      message.textContent='अगर '+email+' पंजीकृत है तो उस पर OTP आएगा। पता गलत है तो “ईमेल बदलें” दबाएँ।';
    }
    retry=Date.now()+60000;
  }catch(e){message.textContent=explain(e,false);}
  finally{waiting=false;refresh();if(target&&!code.disabled)code.focus();}
}
draw();
help.onsubmit=e=>{e.preventDefault();if(e.submitter===sendButton)send(false);else if(target)verify.click();else send(false);};pasteOtp.onclick=async()=>{try{const value=(await navigator.clipboard.readText()).trim();if(!/^\d{6}$/.test(value)){message.textContent='Clipboard में 6-digit OTP नहीं मिला।';return;}help.elements.otp.value=value;message.textContent='OTP paste हो गया। अब Verify करें।';help.elements.otp.focus();}catch{message.textContent='OTP को copy करके OTP box में Paste करें।';help.elements.otp.focus();}};code.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();verify.click();}});resend.onclick=()=>send(true);box.addEventListener('toggle',()=>{if(box.open)clearLoginError();if(box.open&&!target)address.focus();});
const dialog=document.createElement('dialog');dialog.className='profile-dialog';dialog.innerHTML='<h2>नया Password रखें</h2><form class="profile-form"><label>नया Password<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><label>दोबारा Password<input name="confirm" type="password" autocomplete="new-password" minlength="8" required></label><button type="submit">Password सेव करें</button><button type="button" data-close>बंद करें</button><p role="status"></p></form>';document.body.append(dialog);
if(document.body.classList.contains('membership-page'))for(const input of document.querySelectorAll('#memberRegister input[type=password],#memberLogin input[type=password],.profile-dialog input[type=password]')){const wrap=document.createElement('span');wrap.className='member-password-field';input.before(wrap);wrap.append(input);const eye=document.createElement('button');eye.type='button';eye.className='member-password-eye';eye.setAttribute('aria-label','Password दिखाएँ');eye.setAttribute('aria-pressed','false');eye.textContent='👁';eye.onclick=()=>{const visible=input.type==='text';input.type=visible?'password':'text';eye.setAttribute('aria-label',visible?'Password दिखाएँ':'Password छिपाएँ');eye.setAttribute('aria-pressed',String(!visible));input.focus();};wrap.append(eye);}
const form=dialog.querySelector('form'),status=form.querySelector('[role=status]'),save=form.querySelector('[type=submit]');verify.onclick=async()=>{if(waiting||!target||Date.now()>=expires)return;const otp=help.elements.otp.value.trim();if(!/^\d{6}$/.test(otp)){message.textContent='6-digit OTP डालें।';return;}waiting=true;draw();try{await api.verifyRecoveryOtp(target,otp);address.value=target;login.elements.email.value=target;resetCode();message.textContent='OTP सही है। अब नया Password रखें।';if(!dialog.open)dialog.showModal();form.elements.password.focus();}catch(error){message.textContent=explain(error,true);}finally{waiting=false;refresh();if(target){code.focus();code.select();}}};form.querySelector('[data-close]').onclick=()=>dialog.close();let saving=false;
form.onsubmit=async e=>{e.preventDefault();if(saving)return;if(form.elements.password.value!==form.elements.confirm.value){status.textContent='दोनों Password समान रखें।';return;}saving=true;save.disabled=true;try{await api.changeRecoveredPassword(form.elements.password.value);form.reset();login.elements.password.value='';status.textContent='Password बदल गया है। अब अपने account का उपयोग करें।';message.textContent=status.textContent;dialog.close();}catch(error){status.textContent=error.message;}finally{saving=false;save.disabled=false;}};
async function show(){await api.authReady;if(new URLSearchParams(location.search).get('password_reset')==='1'&&api.isRecovery()&&!dialog.open){dialog.showModal();form.elements.password.focus();}if(api.authLinkError()){box.open=true;message.textContent=api.authLinkError();}if(api.isRecovery()&&!dialog.open){dialog.showModal();form.elements.password.focus();}}
const signup=document.getElementById('memberRegister'),showSignup=document.getElementById('memberShowSignup'),showLogin=document.getElementById('memberShowLogin');
if(signup){const signupStatus=document.getElementById('memberRegisterStatus'),loginPanel=login.closest('details');function tab(which){const creating=which==='signup';signup.hidden=!creating;loginPanel.open=!creating;showSignup.setAttribute('aria-pressed',String(creating));showLogin.setAttribute('aria-pressed',String(!creating));}showSignup.onclick=()=>tab('signup');showLogin.onclick=()=>tab('login');tab(api.user()?'login':'signup');document.addEventListener('apanam-cloud-session',()=>{if(api.user())tab('login')});
signup.onsubmit=async e=>{e.preventDefault();if(waiting||!signup.reportValidity())return;waiting=true;const button=signup.querySelector('[type=submit]');button.disabled=true;try{const data=signup.elements;await api.signUp(data.email.value.trim(),data.password.value,{first_name:data.first_name.value.trim(),last_name:data.last_name.value.trim(),phone:data.phone.value.trim()});data.password.value='';signupStatus.textContent='Account request पूरी हुई। Email verify करें, फिर Login और ₹10 भुगतान करें।';window.apanamMembershipPopup?.('Account request भेजी गई','Email के Inbox/Spam में verification link खोलें। उसके बाद Login और ₹10 भुगतान करें।');}catch(error){signupStatus.textContent=error.message;}finally{waiting=false;button.disabled=false;}};}
document.addEventListener('apanam-cloud-session',show);show();
})();
