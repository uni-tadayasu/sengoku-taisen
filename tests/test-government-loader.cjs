'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../government-loader.js'),'utf8');
function fixture(){const elements=[],opened=[],messages=[],timers=new Map();let timerId=0;
 const window={setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),SengokuBridge:{toast:(...args)=>messages.push(args)},document:{querySelector:selector=>({content:selector.slice(selector.indexOf('sengoku-')+8,-2).replace(/-(js|css)$/,'.$1')+'?v=abcdef123456'}),createElement:tag=>({tag,remove(){this.removed=true;}}),head:{append:node=>elements.push(node)}}};
 vm.runInNewContext(source,{window});const finish=kind=>{const stem=kind==='shogunate'?'shogunate-governance':kind==='interim'?'interim-abdication':'insei',name={shogunate:'SengokuShogunateGovernance',insei:'SengokuInsei',interim:'SengokuInterimAbdication'}[kind];window[name]={open:()=>opened.push(kind)};for(const el of elements.filter(x=>!x.removed&&(x.src||x.href).startsWith(stem+'.')))el.onload?.();};return{window,api:window.SengokuGovernment,elements,opened,messages,timers,finish};}
(async()=>{
 const h=fixture();const a=h.api.open('insei'),b=h.api.open('insei');assert.equal(h.elements.length,2);h.finish('insei');await Promise.all([a,b]);assert.deepEqual(h.opened,['insei']);await h.api.open('insei');assert.equal(h.elements.length,2);assert.deepEqual(h.opened,['insei','insei']);
 const r=fixture();const failed=r.api.open('insei');const css=r.elements.find(x=>x.tag==='link'),js=r.elements.find(x=>x.tag==='script');r.window.SengokuInsei={open:()=>r.opened.push('insei')};js.onload();css.onerror();assert.equal(await failed,false);const retry=r.api.open('insei');assert.equal(r.elements.length,3);r.elements[2].onload();assert.equal(await retry,true);assert.deepEqual(r.opened,['insei']);
 const s=fixture();const old=s.api.open('shogunate'),latest=s.api.open('interim');s.finish('interim');await latest;s.finish('shogunate');assert.equal(await old,false);assert.deepEqual(s.opened,['interim']);
 const canceled=fixture();const pending=canceled.api.open('insei');canceled.api.cancel();canceled.finish('insei');assert.equal(await pending,false);assert.equal(canceled.opened.length,0);
 const t=fixture();const hung=t.api.open('insei');for(const fn of [...t.timers.values()])fn();assert.equal(await hung,false);assert(t.elements.every(x=>x.removed));
 const u=fixture();u.window.document.querySelector=()=>({content:'https://evil.test/script.js?v=abcdef123456'});assert.equal(await u.api.open('insei'),false);assert.equal(u.elements.length,0);assert.equal(await u.api.open('unknown'),false);
 console.log('PASS lazy government rooms: shared load, latest intent, cached reopen, CSS failure retry, timeout and exact same-origin assets.');
})().catch(error=>{console.error(error);process.exitCode=1;});
