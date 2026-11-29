/* Let active gestures finish before a background view changes their controls. */
(function(global){
 'use strict';
 function create(document,options={}){
  const view=options.window||document.defaultView||global;
  const now=options.now||(()=>view.performance?.now?.()??Date.now());
  const later=options.setTimeout||view.setTimeout?.bind(view)||setTimeout;
  const clear=options.clearTimeout||view.clearTimeout?.bind(view)||clearTimeout;
  const quiet=Number.isFinite(options.quietMs)?Math.max(0,options.quietMs):220;
  const selectDelay=Number.isFinite(options.selectMs)?Math.max(quiet,options.selectMs):2000;
  const pending=new Map(),pointers=new Set(),keys=new Set(),directEvents=new Set(),listeners=[];
  let timer=null,directTimer=null,quietUntil=0,select=null,selectUntil=0,composition=null,disposed=false,blurred=false,lastTouch=-Infinity;
  const report=options.reportError||(error=>{if(typeof view.reportError==='function')view.reportError(error);else later(()=>{throw error;},0);});
  const trusted=event=>event?.isTrusted!==false;
  const eventKey=event=>event.code||event.key;
  const activateKey=event=>event.key==='Enter'||event.key===' '||event.key==='Spacebar'||event.code==='Space';
  const selectTarget=target=>target?.closest?.('select')||(String(target?.localName||target?.tagName||'').toLowerCase()==='select'?target:null);
  function clearTimer(){if(timer!==null){clear(timer);timer=null;}}
  function active(){return pointers.size>0||keys.size>0||composition!==null;}
  function deadline(){
   if(select&&(select.isConnected===false||now()>=selectUntil))select=null;
   return Math.max(quietUntil,select?selectUntil:0);
  }
  function direct(){return Array.from(directEvents).some(event=>event.eventPhase>0);}
  function schedule(){
   clearTimer();
   if(disposed||document.hidden||blurred||!pending.size||active())return;
   timer=later(flush,Math.max(0,deadline()-now()));
  }
  function flush(){
   timer=null;
   if(disposed||document.hidden||blurred||!pending.size)return;
   if(active()||deadline()>now()){schedule();return;}
   const work=[...pending];
   for(const [key,entry]of work){
    if(disposed)break;
    // A callback can synchronously supersede another queued surface. A newer
    // callback for that key owns its next paint instead of this older one.
    if(pending.get(key)!==entry)continue;
    pending.delete(key);
    try{if(entry.host?.isConnected!==false&&entry.current())entry.draw();}catch(error){report(error);}
   }
   schedule();
  }
  function noteDirect(event){
   if(!trusted(event))return;
   directEvents.add(event);
   // Native event dispatch can perform microtask checkpoints between listeners.
   // eventPhase protects the actual handler without granting later tasks a
   // bypass; release event references at the following task boundary.
   if(directTimer===null)directTimer=later(()=>{directEvents.clear();directTimer=null;},0);
  }
  function pause(delay=quiet){quietUntil=Math.max(quietUntil,now()+delay);schedule();}
  function chooseSelect(event){select=selectTarget(event.target);selectUntil=select?now()+selectDelay:0;}
  function pointerDown(event){
   if(!trusted(event))return;noteDirect(event);chooseSelect(event);
   // Native select popups can consume pointerup as well as keyup. Their
   // bounded popup hold must not leave an indefinite active pointer behind.
   const id=event.pointerId??'mouse';if(select)pointers.delete(id);else pointers.add(id);pause();
  }
  function pointerUp(event){
   if(!trusted(event))return;noteDirect(event);pointers.delete(event.pointerId??'mouse');
   // Older touch browsers dispatch their synthesized click after touchend.
   pause(event.pointerType==='touch'?Math.max(quiet,350):quiet);
  }
  function pointerMove(event){
   if(!trusted(event))return;
   // A mouse released outside the page may return without a matching up event.
   if(!event.buttons){if(pointers.delete(event.pointerId??'mouse'))pause();return;}
   noteDirect(event);pause();
  }
  function touch(event){
   if(!trusted(event))return;lastTouch=now();noteDirect(event);pointers.clear();
   for(const point of event.touches||[])if(!selectTarget(point.target||event.target))pointers.add(point.identifier);
   if(event.type==='touchstart')chooseSelect(event);
   pause(event.type==='touchend'||event.type==='touchcancel'?Math.max(quiet,350):quiet);
  }
  function keydown(event){
   if(!trusted(event))return;noteDirect(event);
   // Native select popups can consume keyup. Their own bounded popup hold
   // protects selection without leaving a permanently held activation key.
   if(!event.isComposing&&!composition&&!selectTarget(event.target)&&activateKey(event))keys.add(eventKey(event));
   if(event.key==='Escape'){select=null;selectUntil=0;}
   else if(selectTarget(event.target)){chooseSelect(event);}
   pause();
  }
  function keyup(event){if(!trusted(event))return;noteDirect(event);keys.delete(eventKey(event));pause();}
  function action(event){
   if(!trusted(event))return;noteDirect(event);
   if(event.type==='change'||event.type==='input'){select=null;selectUntil=0;}
   pause();
  }
  function releaseGestures(){
   pointers.clear();keys.clear();directEvents.clear();composition=select=null;quietUntil=selectUntil=0;
   clearTimer();if(directTimer!==null){clear(directTimer);directTimer=null;}
  }
  function listen(target,type,listener){
   if(!target?.addEventListener)return;
   const settings={capture:true,passive:true};target.addEventListener(type,listener,settings);listeners.push([target,type,listener,settings]);
  }
  if(typeof view.PointerEvent==='function'){
   listen(document,'pointerdown',pointerDown);listen(document,'pointerup',pointerUp);listen(document,'pointercancel',pointerUp);listen(document,'pointermove',pointerMove);
  }else{
   for(const type of ['touchstart','touchmove','touchend','touchcancel'])listen(document,type,touch);
   listen(document,'mousedown',event=>{if(now()-lastTouch>800)pointerDown(event);});
   listen(document,'mouseup',event=>{if(now()-lastTouch>800)pointerUp(event);});
   listen(document,'mousemove',event=>{if(now()-lastTouch>800)pointerMove(event);});
  }
  for(const type of ['click','input','change','submit'])listen(document,type,action);
  listen(document,'keydown',keydown);listen(document,'keyup',keyup);
  for(const type of ['wheel','scroll'])listen(document,type,event=>{if(trusted(event))pause();});
  listen(document,'compositionstart',event=>{if(trusted(event)){noteDirect(event);composition=event.target||document;pause();}});
  listen(document,'compositionend',event=>{if(trusted(event)){noteDirect(event);composition=null;pause();}});
  listen(document,'focusout',event=>{if(event.target===composition)composition=null;if(event.target===select){select=null;selectUntil=0;}schedule();});
  // Window capture also receives ordinary input focus/blur events. Only an
  // actual window blur releases gestures. Keep the latest view callback for
  // return, then recheck its account/navigation scope before it can repaint.
  listen(view,'blur',event=>{if(event.target===view){blurred=true;releaseGestures();}});
  listen(view,'focus',event=>{if(event.target===view){blurred=false;pause();}});
  listen(document,'visibilitychange',()=>{if(document.hidden)releaseGestures();else pause();});
  return {
   defer(key,draw,{current=()=>true,force=false,host=key?.nodeType?key:null}={}){
    if(typeof draw!=='function')throw TypeError('InteractionGuard.defer requires a render callback.');
    if(disposed||force||direct()||!document.hidden&&!blurred&&!active()&&deadline()<=now()){
     pending.delete(key);schedule();return false;
    }
    pending.set(key,{draw,current,host});schedule();return true;
   },
   cancel(key){const removed=pending.delete(key);schedule();return removed;},
   dispose(){if(disposed)return;disposed=true;pending.clear();releaseGestures();for(const [target,type,listener,settings]of listeners)target.removeEventListener?.(type,listener,settings);listeners.length=0;}
  };
 }
 const api={create};if(global.document)Object.assign(api,create(global.document));
 global.SengokuInteractionGuard=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
