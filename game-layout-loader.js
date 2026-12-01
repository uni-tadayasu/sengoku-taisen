/* Keep the small title visible while the full game stylesheet downloads. */
(function(global){
'use strict';
const doc=global.document;
let link=doc.querySelector('link[data-sengoku-game-layout]');
let ready=!link,failed=false,pending=null;
let titleActionPending=false;
function activate(){
 if(link)link.media='all';
 ready=true;failed=false;
}
function load(){
 if(ready)return Promise.resolve();
 if(pending)return pending;
 if(failed){
  // Retry only after a deliberate start attempt. Preserve the fingerprint,
  // cascade position and normal HTTP cache rather than busting every cache.
  const replacement=link.cloneNode(false);
  replacement.media='print';link.replaceWith(replacement);link=replacement;
  failed=false;
 }
 if(link.sheet){activate();return Promise.resolve();}
 const current=link;
 pending=new Promise((resolve,reject)=>{
  let timer;
  function finish(error){
   global.clearTimeout(timer);
   current.removeEventListener('load',onLoad);
   current.removeEventListener('error',onError);
   if(error){failed=true;reject(error);}
   else{activate();resolve();}
  }
  const onLoad=()=>finish();
  const onError=()=>finish(new Error('Game styles are unavailable'));
  current.addEventListener('load',onLoad,{once:true});
  current.addEventListener('error',onError,{once:true});
  timer=global.setTimeout(onError,20000);
  // A cached stylesheet can finish between the initial check and listeners.
  if(current.sheet)finish();
 }).finally(()=>{pending=null;});
 return pending;
}
global.SengokuGameLayout={isReady:()=>ready,ready:load};
void load().catch(()=>{});
// Settings and the public profile directory can be opened from the title.
// Keep their explicit click, but wait until the same shared CSS is ready.
// Audio controls do not need the game stylesheet and stay immediate.
doc.addEventListener?.('click',event=>{
 if(ready||global.SENGOKU_AT_TITLE!==true)return;
 const target=event.target?.closest?.('[data-action="settings"],[data-action="community"]');
 if(!target?.closest?.('#launch-screen'))return;
 event.preventDefault();event.stopImmediatePropagation();
 if(titleActionPending||target.disabled)return;
 titleActionPending=true;target.disabled=true;target.setAttribute('aria-busy','true');
 const status=doc.querySelector('[data-title-status]');
 const report=text=>{if(status){status.textContent=text;if(text)status.setAttribute('data-layout-feedback','');else status.removeAttribute('data-layout-feedback');}};
 report('画面を準備しています…');
 void load().then(()=>{
  report('');target.disabled=false;
  if(global.SENGOKU_AT_TITLE===true&&target.isConnected)target.click();
 }).catch(()=>{if(global.SENGOKU_AT_TITLE===true)report('画面を読み込めませんでした。もう一度ボタンを押してお試しください。');})
 .finally(()=>{titleActionPending=false;target.disabled=false;target.removeAttribute('aria-busy');});
},true);
})(window);
