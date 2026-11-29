'use strict';
// Deterministic browser event phases and timer deadlines for the production
// interaction guard. Application handlers still execute their real functions.
const assert=require('node:assert/strict');
const {create}=require('../../interaction-guard.js');
function attach(document,view){
 let now=0,serial=0;const timers=new Map(),errors=[],targets=new Map();
 for(const target of [document,view]){
  const events=new Map();targets.set(target,events);
  target.addEventListener=(type,callback)=>{if(!events.has(type))events.set(type,new Set());events.get(type).add(callback);};
  target.removeEventListener=(type,callback)=>events.get(type)?.delete(callback);
 }
 view.PointerEvent=function PointerEvent(){};
 const guard=create(document,{window:view,now:()=>now,setTimeout:(callback,delay)=>{timers.set(++serial,{callback,at:now+delay});return serial;},clearTimeout:id=>timers.delete(id),reportError:error=>errors.push(error)});
 view.SengokuInteractionGuard=guard;
 return{guard,
  event(type,properties={},handler=()=>{},target=document){const event={type,eventPhase:1,isTrusted:true,target:document.activeElement,...properties};for(const callback of targets.get(target)?.get(type)||[])callback(event);event.eventPhase=3;handler(event);event.eventPhase=0;return event;},
  advance(ms){const end=now+ms;let passes=0;while(true){const next=[...timers].filter(([,value])=>value.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next)break;assert(++passes<100,'queued rendering must settle');now=next[1].at;timers.delete(next[0]);next[1].callback();}now=end;assert.deepEqual(errors,[]);}
 };
}
module.exports={attach};
