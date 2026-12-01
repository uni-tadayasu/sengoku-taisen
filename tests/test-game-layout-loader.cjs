'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','game-layout-loader.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({cached=false,missing=false}={}){
 const links=[],timers=new Map(),events=new Map();let serial=0;
 const attrs=new Map(),status={textContent:'',setAttribute:(key,value)=>attrs.set(key,value),removeAttribute:key=>attrs.delete(key)};
 function create(){
  const handlers=new Map();
  const link={href:'https://game.test/game-layout.bundle.css?v=123456abcdef',media:'print',sheet:null,
   addEventListener:(type,handler)=>handlers.set(type,handler),removeEventListener:type=>handlers.delete(type),
   cloneNode(){const copy=create();copy.href=this.href;return copy;},
   replaceWith(next){links.splice(links.indexOf(this),1,next);},
   emit(type){handlers.get(type)?.();},handlers};
  return link;
 }
 const first=create();if(cached)first.sheet={};if(!missing)links.push(first);
 const window={SENGOKU_AT_TITLE:true,document:{querySelector:selector=>selector==='[data-title-status]'?status:links[0],addEventListener:(type,callback)=>events.set(type,callback)},setTimeout(fn){timers.set(++serial,fn);return serial;},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(source,{window});
 return{api:window.SengokuGameLayout,links,timers,status,events};
}
(async()=>{
 const cached=fixture({cached:true});assert.equal(cached.api.isReady(),true);assert.equal(cached.links[0].media,'all');assert.equal(cached.timers.size,0);
 const delayed=fixture();const first=delayed.api.ready(),second=delayed.api.ready();assert.equal(first,second,'concurrent entry uses one download');assert.equal(delayed.api.isReady(),false);
 delayed.links[0].sheet={};delayed.links[0].emit('load');await first;assert.equal(delayed.api.isReady(),true);assert.equal(delayed.links[0].media,'all');assert.equal(delayed.timers.size,0);
 const failed=fixture();const pending=failed.api.ready();failed.links[0].emit('error');await assert.rejects(pending);assert.equal(failed.api.isReady(),false);await tick();
 const old=failed.links[0],retry=failed.api.ready();assert.notEqual(failed.links[0],old);assert.equal(failed.links.length,1,'retry preserves one stylesheet at the same cascade position');assert.equal(failed.links[0].href,old.href,'content fingerprint is preserved');failed.links[0].emit('load');await retry;assert(failed.api.isReady());
 const timeout=fixture();const waiting=timeout.api.ready();[...timeout.timers.values()][0]();await assert.rejects(waiting);assert.equal(timeout.timers.size,0);assert.equal(timeout.api.isReady(),false);
 const absent=fixture({missing:true});await absent.api.ready();assert(absent.api.isReady(),'unbundled fixtures can enter without a loading gate');
 const dialog=fixture();let clicks=0,stopped=false;
 const target={disabled:false,isConnected:true,closest:()=>target,setAttribute(){},removeAttribute(){},click(){clicks++;}};
 dialog.events.get('click')({target,preventDefault(){},stopImmediatePropagation(){stopped=true;}});
 assert(stopped);assert(target.disabled);assert.equal(clicks,0,'a title dialog must wait for styling');
 dialog.links[0].emit('load');await tick();assert.equal(clicks,1);assert.equal(target.disabled,false);assert.equal(dialog.status.textContent,'');
 const sound=fixture();let audioStopped=false;
 sound.events.get('click')({target:{closest:()=>null},preventDefault(){audioStopped=true;},stopImmediatePropagation(){audioStopped=true;}});
 assert.equal(audioStopped,false,'title audio controls remain immediate while styles download');sound.links[0].emit('load');await tick();
 const dialogError=fixture();dialogError.events.get('click')({target,preventDefault(){},stopImmediatePropagation(){}});
 dialogError.links[0].emit('error');await tick();assert.equal(target.disabled,false);assert.match(dialogError.status.textContent,/もう一度/);
 console.log('PASS game stylesheet cached/delayed readiness, shared load, error retry, timeout and unchanged fingerprint.');
})().catch(error=>{console.error(error);process.exitCode=1;});
