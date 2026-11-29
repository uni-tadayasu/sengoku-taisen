'use strict';
const assert=require('node:assert/strict');
const {create}=require('../../interaction-guard.js');
function interactionFixture(doc){
 const listeners=new Map(),timers=new Map();let time=0,sequence=0;
 const originalAdd=doc.addEventListener.bind(doc),originalRemove=doc.removeEventListener.bind(doc);
 doc.addEventListener=(type,fn,settings)=>{if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);originalAdd(type,fn,settings);};
 doc.removeEventListener=(type,fn,settings)=>{listeners.get(type)?.delete(fn);originalRemove(type,fn,settings);};
 const view={PointerEvent:function(){},addEventListener(){},removeEventListener(){}};
 const guard=create(doc,{window:view,now:()=>time,setTimeout:(fn,delay)=>{const id=++sequence;timers.set(id,{fn,at:time+delay});return id;},clearTimeout:id=>timers.delete(id),reportError:error=>{throw error;}});
 return{guard,
  dispatch(type,properties={},action=()=>{}){const event={type,eventPhase:1,isTrusted:true,...properties};for(const listener of listeners.get(type)||[])listener(event);event.eventPhase=3;action(event);event.eventPhase=0;},
  advance(ms){const end=time+ms;let passes=0;while(true){const due=[...timers].filter(([,job])=>job.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!due)break;assert(++passes<100,'a held gesture must not poll');time=due[1].at;timers.delete(due[0]);due[1].fn();}time=end;},
  dispose(){guard.dispose();doc.addEventListener=originalAdd;doc.removeEventListener=originalRemove;}
 };
}
module.exports={interactionFixture};
