/* Count actual index work against the previous implementation. No browser or network timing. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup}=require('../tests/helpers/dom-model.cjs');
const previousPath=process.argv[2];
if(!previousPath||!path.isAbsolute(previousPath))throw Error('Pass the absolute path to the previous live-dom.js.');
const selectors=['[data-action]','[data-officer-health]','[data-job-clock]','[data-cost-resource]','[data-player-avatar]'];
function measure(file){
 const module={exports:{}};vm.runInNewContext(fs.readFileSync(file,'utf8'),{module,console},{filename:file});
 const {doc,host}=setup();let observer,checks=0,retainedChecks=0;
 class Observer{constructor(callback){this.callback=callback;this.records=[];observer=this;}observe(){}takeRecords(){return this.records.splice(0);}disconnect(){}}
 const row=index=>'<article id="row-'+index+'"><button data-action="train">訓練<span data-officer-health="'+index+'">100</span></button><span data-job-clock="'+index+'">残り60秒</span><span data-cost-resource="gold">1000</span><span data-player-avatar="'+index+'">領主</span></article>';
 host.innerHTML=Array.from({length:128},(_,index)=>row(index)).join('');
 const index=module.exports.create(doc,Observer),rows=[...host.childNodes],controls=new Set(selectors.flatMap(selector=>index.nodes(selector)));
 const connected=node=>{for(let current=node;current;current=current.parentNode)if(current===doc.body)return true;return false;};
 for(const node of controls)Object.defineProperty(node,'isConnected',{get(){checks++;if(connected(node))retainedChecks++;return connected(node);}});
 const record=(target,addedNodes=[],removedNodes=[])=>observer.records.push({type:'childList',target,addedNodes,removedNodes});
 function verify(){for(const selector of selectors)assert.deepEqual(new Set(index.nodes(selector)),new Set(doc.querySelectorAll(selector)),selector);}
 // A facility/portrait overlay can replace its SVG without changing controls.
 for(let tick=0;tick<60;tick++){
  const parent=rows[tick%rows.length].firstElementChild,svg=doc.createElement('svg');svg.appendChild(doc.createElement('path'));
  parent.appendChild(svg);record(parent,[svg]);index.nodes('[data-action]');
  svg.remove();record(parent,[],[svg]);index.nodes('[data-action]');
 }
 verify();const decorativeRemovals={batches:60,connectionChecks:checks,retainedControlChecks:retainedChecks};
 checks=retainedChecks=0;
 // Ordinary changing list rows are also pruned locally, with every selector checked.
 for(const node of rows.slice(0,16)){node.remove();record(host,[],[node]);verify();}
 const rowRemovals={batches:16,connectionChecks:checks,retainedControlChecks:retainedChecks};
 assert.equal(index.nodes('[data-action]').length,112);
 index.dispose();return{decorativeRemovals,rowRemovals};
}
const before=measure(previousPath),after=measure(path.join(__dirname,'../live-dom.js'));
const result={measurement:'Actual isConnected reads on cached controls in a deterministic DOM fixture. This measures removal-index work, not browser FPS, network latency or whole-site speed.',scenario:{rows:128,controlsPerRow:5,decorativeRemovalBatches:60,rowRemovalBatches:16},before,after};
result.reductionPercent=Object.fromEntries(Object.keys(before).map(key=>[key,100*(1-after[key].connectionChecks/before[key].connectionChecks)]));
console.log(JSON.stringify(result,null,2));
