'use strict';
const assert=require('node:assert/strict');
const {create}=require('../../interaction-guard.js');

// Drive the real guard with native event phases and a deterministic clock while
// keeping the mounted DOM fixture's control handlers and renderers unchanged.
function bindInteractionGuard(win){
  const doc=win.document,listeners=new Map(),timers=new Map();let time=0,sequence=0;
  doc.addEventListener=(type,listener)=>{if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(listener);};
  doc.removeEventListener=(type,listener)=>listeners.get(type)?.delete(listener);
  win.PointerEvent=function PointerEvent(){};
  win.SengokuInteractionGuard=create(doc,{window:win,now:()=>time,
    setTimeout(fn,delay){const id=++sequence;timers.set(id,{fn,at:time+delay});return id;},clearTimeout:id=>timers.delete(id),reportError:error=>{throw error;}});
  function advance(ms){
    const end=time+ms;let turns=0;
    for(;;){
      const next=[...timers].filter(([,timer])=>timer.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next)break;
      assert(++turns<100,'background rendering must not poll during a held gesture');
      time=next[1].at;timers.delete(next[0]);next[1].fn();
    }
    time=end;
  }
  function dispatch(type,properties={}){
    const event={type,target:doc,pointerId:1,eventPhase:1,isTrusted:true,...properties};
    for(const listener of listeners.get(type)||[])listener(event);
    event.eventPhase=3;event.target.dispatchEvent?.(event);event.eventPhase=0;
    return event;
  }
  return {advance,dispatch,dispose:()=>win.SengokuInteractionGuard.dispose()};
}
module.exports={bindInteractionGuard};
