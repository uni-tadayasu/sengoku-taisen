'use strict';
// Navigation must release hidden artwork trees and restore reused dialog nodes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(path.join(__dirname,'../artwork.js'),'utf8');

function fixture(markup){
 const {doc,host,$}=setup(),observed=new Set(),requests=[],frames=[],handlers={},documentHandlers={};
 host.innerHTML=markup;doc.readyState='complete';doc.hidden=false;
 doc.addEventListener=(name,fn)=>documentHandlers[name]=fn;
 let mutations,intersections;
 class IntersectionObserver{
  constructor(callback){intersections=callback;}
  observe(node){observed.add(node);}
  unobserve(node){observed.delete(node);}
 }
 class MutationObserver{constructor(callback){mutations=callback;}observe(){}}
 const window={SENGOKU_AT_TITLE:false,innerWidth:1200,innerHeight:800,IntersectionObserver,addEventListener:(name,fn)=>handlers[name]=fn};
 vm.runInNewContext(source,{window,document:doc,IntersectionObserver,MutationObserver,requestAnimationFrame:fn=>frames.push(fn),Image:class{set src(url){this.url=url;requests.push(this);}}});
 return{doc,host,$,window,observed,requests,frames,handlers,mutate:records=>mutations(records),intersect:node=>intersections([{target:node,isIntersecting:true,boundingClientRect:node.getBoundingClientRect()}]),visibility:hidden=>{doc.hidden=hidden;documentHandlers.visibilitychange?.();}};
}
function row(){return '<section><span data-art-url="portrait.webp"></span><button>家臣を選ぶ</button></section>';}
const deadline=setTimeout(()=>{throw Error('Artwork lifecycle checks did not settle');},5000);

(async()=>{
 const f=fixture('<div id="roster">'+row().repeat(120)+'</div><div id="next"></div>');
 const roster=f.$('#roster'),targets=[...f.observed];
 assert.equal(targets.length,120,'Each illustration has one visibility subscription; controls have none');
 roster.remove();f.mutate([{target:f.host,removedNodes:[roster],addedNodes:[]}]);
 assert.equal(f.observed.size,0,'Changing screens releases every detached observer target');
 for(const target of targets)f.intersect(target);
 assert.equal(f.requests.length,0,'Queued callbacks cannot start downloads for a discarded view');

 f.host.appendChild(roster);f.mutate([{target:f.host,removedNodes:[],addedNodes:[roster]}]);
 f.frames.shift()();
 assert.equal(f.observed.size,120,'Reopened cached dialogs restore unfinished image subscriptions');
 assert.equal(roster.querySelectorAll('button svg').length,0,'Controls keep their own label; reusing a dialog adds no decoration');

 f.$('#next').appendChild(roster);f.mutate([{target:f.host,removedNodes:[roster],addedNodes:[]},{target:f.$('#next'),removedNodes:[],addedNodes:[roster]}]);
 assert.equal(f.observed.size,120,'Moving a still-connected tree preserves active subscriptions');
 while(f.frames.length)f.frames.shift()();
 assert.equal(f.observed.size,120);

 const image=roster.querySelector('[data-art-url]');
 f.intersect(image);assert.equal(f.requests.length,1);f.requests[0].onload();await Promise.resolve();await Promise.resolve();
 assert.equal(image.dataset.artReady,'1');assert(!f.observed.has(image));
 console.log('PASS 120 detached illustration targets released, reused dialogs restored, connected moves preserved, stale callbacks ignored.');

 const large=fixture('<section id="large"></section>'),list=large.$('#large');
 const rows=Array.from({length:600},()=>{const node=large.doc.createElement('section');node.innerHTML='<button>選択</button><span data-art-url="row.webp"></span>';list.append(node);return node;});
 let comparisons=0;
 for(const node of rows){
  // Browser isConnected is constant time; avoid counting the fixture's
  // recursive emulation as work done by the production queue.
  for(const connected of [node,node.firstElementChild])Object.defineProperty(connected,'isConnected',{get:()=>true});
  const contains=node.contains.bind(node);node.contains=target=>{comparisons++;return contains(target);};
 }
 // Queue descendants before ancestors, and many independent siblings. They
 // must be decorated exactly once without an all-pairs containment scan.
 const records=rows.flatMap(node=>[
  {target:node,removedNodes:[],addedNodes:[node.firstElementChild]},
  {target:list,removedNodes:[],addedNodes:[node]}
 ]);
 comparisons=0;large.mutate(records);
 assert(comparisons<=rows.length*4,'Queueing 600 sibling additions must use bounded ancestor walks, not pairwise subtree comparisons.');
 assert.equal(large.frames.length,1,'A large insertion shares one decoration frame.');
 large.frames.shift()();
 assert.equal(list.querySelectorAll('button svg').length,0,'Controls gain no generic symbol');
 assert.equal(large.observed.size,600);
 console.log('PASS 600 sibling insertions coalesced in one frame with no quadratic subtree comparisons.');

 const hidden=fixture('<dialog id="closed"><span data-art-url="closed.webp"></span></dialog><section hidden><span data-art-url="hidden.webp"></span></section><section inert><span data-art-url="inert.webp"></span></section><dialog open><span id="visible" data-art-url="visible.webp"></span></dialog>');
 const reads=[];
 for(const node of hidden.doc.querySelectorAll('[data-art-url]'))node.getBoundingClientRect=()=>{reads.push(node.dataset.artUrl);return{top:0,left:0,right:80,bottom:100,width:80,height:100};};
 const loading=hidden.window.SengokuArt.readyCurrent();
 assert.deepEqual(reads,['visible.webp'],'Closed, hidden and inert subtrees never force geometry reads');
 assert.deepEqual(hidden.requests.map(request=>request.url),['visible.webp']);
 hidden.requests[0].onload();await loading;
 hidden.$('#closed').open=true;
 const reopened=hidden.window.SengokuArt.readyCurrent();
 assert.equal(hidden.requests.at(-1).url,'closed.webp','Opening the dialog makes its artwork available normally');
 hidden.requests.at(-1).onload();await reopened;
 console.log('PASS hidden dialogs avoid layout and image work until they are opened.');

 const pending=fixture('<dialog id="pending" open><span data-art-url="large.webp" data-art-small="small.webp" data-small-width="40" data-small-height="40"></span></dialog>'),dialog=pending.$('#pending'),painting=dialog.querySelector('[data-art-url]');
 let measured=0;painting.getBoundingClientRect=()=>{measured++;return{top:0,left:0,right:200,bottom:200,width:200,height:200};};
 const preview=pending.window.SengokuArt.readyCurrent();assert.equal(pending.requests[0].url,'small.webp');dialog.open=false;measured=0;
 pending.requests[0].onload();await preview;
 assert.equal(measured,0,'Closing while a preview decodes must not measure the hidden dialog');assert.equal(pending.requests.length,1,'The hidden dialog must not upgrade to the larger atlas');assert.equal(painting.dataset.artReady,undefined);assert(pending.observed.has(painting));
 dialog.open=true;const upgraded=pending.window.SengokuArt.readyCurrent();await Promise.resolve();await Promise.resolve();assert.equal(pending.requests.at(-1).url,'large.webp');assert.equal(painting.dataset.artSource,'small.webp');
 dialog.open=false;pending.requests.at(-1).onload();await upgraded;assert.equal(painting.dataset.artSource,'small.webp','An in-flight full image waits until the dialog is visible before repainting');
 dialog.open=true;await pending.window.SengokuArt.readyCurrent();assert.equal(painting.dataset.artSource,'large.webp');assert.equal(pending.requests.length,2,'Reopening reuses both decoded atlases without another request');
 console.log('PASS dialogs closed during preview or full-image decoding remain idle and reuse decoded images on reopen.');

 const background=fixture('<section><span data-art-url="large.webp" data-art-small="small.webp" data-small-width="40" data-small-height="40"></span></section>'),backgroundArt=background.host.querySelector('[data-art-url]');
 let backgroundMeasures=0;backgroundArt.getBoundingClientRect=()=>{backgroundMeasures++;return{top:0,left:0,right:200,bottom:200,width:200,height:200};};
 const first=background.window.SengokuArt.readyCurrent();assert.equal(background.requests[0].url,'small.webp');background.visibility(true);backgroundMeasures=0;
 background.requests[0].onload();for(let turn=0;turn<5;turn++)await Promise.resolve();
 assert.equal(background.requests.length,1,'A background tab must not start the large atlas after its preview finishes');assert.equal(backgroundMeasures,0);assert.equal(backgroundArt.dataset.artReady,undefined);
 await first;
 await background.window.SengokuArt.readyCurrent();assert.equal(backgroundMeasures,0,'Explicit readiness checks must not measure a hidden tab');
 background.visibility(false);assert.equal(background.frames.length,1,'Returning to a tab resumes its visible paintings');background.frames.shift()();
 for(let turn=0;turn<5;turn++)await Promise.resolve();assert.equal(background.requests.length,2);assert.equal(background.requests[1].url,'large.webp');assert.equal(backgroundArt.dataset.artSource,'small.webp');
 background.requests[1].onload();for(let turn=0;turn<5;turn++)await Promise.resolve();assert.equal(backgroundArt.dataset.artSource,'large.webp');
 console.log('PASS hidden tabs stop preview-to-original upgrades and resume visible artwork once without repeating the preview request.');

 const failed=fixture('<dialog id="failed" open><span data-art-url="fallback.webp" data-art-small="thumbnail.webp" data-small-width="80" data-small-height="80"></span></dialog>'),failedDialog=failed.$('#failed'),failedArt=failedDialog.querySelector('[data-art-url]');
 failedArt.getBoundingClientRect=()=>({top:0,left:0,right:40,bottom:40,width:40,height:40});
 const thumbnail=failed.window.SengokuArt.readyCurrent();assert.equal(failed.requests[0].url,'thumbnail.webp');failedDialog.open=false;failed.requests[0].onerror();for(let turn=0;turn<5;turn++)await Promise.resolve();
 assert.equal(failed.requests.length,1,'A thumbnail failure cannot launch its full-size fallback for a closed dialog');assert(failed.observed.has(failedArt));assert(!failedArt.classList.contains('art-error'));
 await thumbnail;
 failedDialog.open=true;const retry=failed.window.SengokuArt.readyCurrent();assert.equal(failed.requests[1].url,'thumbnail.webp');failed.requests[1].onerror();for(let turn=0;turn<5;turn++)await Promise.resolve();assert.equal(failed.requests[2].url,'fallback.webp');failed.requests[2].onload();await retry;assert.equal(failedArt.dataset.artSource,'fallback.webp');
 console.log('PASS thumbnail fallback stays deferred while a dialog is closed and recovers when it is reopened.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>clearTimeout(deadline));
