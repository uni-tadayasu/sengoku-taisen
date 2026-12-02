/* Deterministic DOM traversal counts; this is not browser or network timing. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,Node}=require('../tests/helpers/dom-model.cjs');
const selectors=[
 '[data-action]','[data-recruit-reason]','[data-branch-parent]',
 '#new-start-castle,#new-difficulty,.clan-choice,[data-action="choose-residency-mode"],[data-action="residency-retry"]',
 '[data-magatama-balance]','[data-cost-resource]','[data-branch-commands]',
 '[data-army-health-stat]','[data-army-health-stat-bar]','[data-job-clock]','[data-job-progress]',
 '[data-officer-health]','[data-durability-live]','[data-rank-rice-bonus]','[data-economy-panel]'
];
const identitySelectors=['[data-player-avatar]','[data-city-honors-player]','[data-affiliation-player]','[data-court-player]'];
function fixture(root=path.resolve(__dirname,'..')){
 const {doc,host}=setup(),observers=[];let documentScans=0;
 const query=doc.querySelectorAll.bind(doc);doc.querySelectorAll=selector=>{documentScans++;return query(selector);};
 class Observer{
  constructor(callback){this.callback=callback;this.records=[];observers.push(this);}
  observe(_target,options){this.options=options;}
  takeRecords(){return this.records.splice(0);}
  disconnect(){this.disconnected=true;}
 }
 doc.onAttributeChange=({node,name})=>{for(const observer of observers)if(!observer.disconnected&&observer.options?.attributes&&observer.options.attributeFilter.includes(name))observer.records.push({type:'attributes',target:node,attributeName:name});};
 const scope={document:doc,MutationObserver:Observer,console,URL,SENGOKU_API_BASE:'https://example.test/api/v1'};
 scope.window=scope;vm.createContext(scope);
 for(const file of ['live-dom.js','avatar.js','public-court.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),scope,{filename:file});
 const children=(target,addedNodes=[],removedNodes=[])=>{for(const observer of observers)if(!observer.disconnected)observer.records.push({type:'childList',target,addedNodes,removedNodes});};
 const add=html=>{const section=doc.createElement('section');section.innerHTML=html;host.appendChild(section);children(host,[section]);return section;};
 const nodes=selector=>Array.from(scope.SengokuLiveDOM.nodes(selector));
 const person=id=>({id,name:'領主'+id,avatarVersion:null});
 const identity=id=>scope.SengokuAvatar.markup(person(id))+scope.SengokuCityHonors.slot(id)+scope.SengokuPublicCourt.affiliationMarkup({id,clan:'織田家'})+scope.SengokuPublicCourt.slot(id);
 const card=id=>'<article data-stable-key="'+id+'"><button data-action="upgrade" data-id="farm" class="clan-choice">施設</button><span data-recruit-reason="officer"></span><select data-branch-parent="edo"></select><span data-magatama-balance></span><span data-cost-resource="gold"></span><span data-branch-commands></span><span data-army-health-stat="lead"></span><i data-army-health-stat-bar="lead"></i><span data-job-clock="building:farm"></span><i data-job-progress="building:farm"></i><span data-officer-health="officer"></span><span data-durability-live="edo"></span><span data-rank-rice-bonus></span><section data-economy-panel></section>'+identity(id)+'</article>';
 return{doc,host,scope,query,nodes,children,add,card,identity,scans:()=>documentScans};
}
function audit(root){
 const f=fixture(root),measure={};f.add(Array.from({length:64},(_,i)=>f.card('u_start_'+i)).join(''));
 for(const selector of selectors)assert.equal(f.nodes(selector).length,64);
 measure.initialControlDocumentScans=f.scans();
 const added=f.add(Array.from({length:64},(_,i)=>f.card('u_added_'+i)).join(''));
 let insertionScans=0;const query=added.querySelectorAll.bind(added);added.querySelectorAll=selector=>{insertionScans++;return query(selector);};
 for(const selector of selectors)assert.equal(f.nodes(selector).length,128);
 measure.insertedTreeScans=insertionScans;
 const before=f.scans();
 for(let i=0;i<30;i++){f.scope.SengokuAvatar.observe({clock:{revision:i,elapsedMs:i*1000}});f.scope.SengokuPublicCourt.update({clock:{revision:i,elapsedMs:i*1000}});}
 measure.thirtyMetadataResponsesDocumentScans=f.scans()-before;
 for(const selector of [...selectors,...identitySelectors])assert.deepEqual(new Set(f.nodes(selector)),new Set(f.query(selector)),selector);
 measure.rows=128;measure.responseBatches=30;measure.correctMembership=true;
 return measure;
}
function auditStable(root=path.resolve(__dirname,'..')){
 const {patch}=require(path.join(root,'stable-dom.js')),{doc,host}=setup();
 const markup=value=>Array.from({length:128},(_,i)=>`<article data-player-id="u_row_${i}"><button data-action="building" data-id="farm-${i}" class="button"><span>${value}</span></button><input name="draft-${i}" value="${value}"><i style="width:${value}%;color:gold"></i></article>`).join('');
 patch(host,markup(10));const rows=[...host.childNodes],draft=rows[50].querySelector('input');draft.value='書きかけ';draft.focus();draft.setSelectionRange(1,3);
 const descriptor=Object.getOwnPropertyDescriptor(Node.prototype,'attributes');let reads=0,result;
 Object.defineProperty(Node.prototype,'attributes',{...descriptor,get(){reads++;return descriptor.get.call(this);}});
 try{result=patch(host,markup(20));}finally{Object.defineProperty(Node.prototype,'attributes',descriptor);}
 assert.equal(result.added,0);assert.equal(result.removed,0);assert.equal(result.text,128);assert.deepEqual(host.childNodes,rows);assert.equal(draft.value,'書きかけ');assert.equal(doc.activeElement,draft);assert.equal(draft.selectionStart,1);
 for(const row of rows)assert.equal(row.querySelector('i').style.getPropertyValue('width'),'20%');
 return{rows:128,sourceAttributeReads:reads,addedNodes:result.added,removedNodes:result.removed,textUpdates:result.text,retainedInputs:true};
}
if(require.main===module){const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));console.log(JSON.stringify({measurement:'DOM selector traversals and source attribute reads in the deterministic DOM fixture; not elapsed time or device FPS',source:root,results:audit(root),stableDOM:auditStable(root)},null,2));}
module.exports={fixture,audit,auditStable,selectors,identitySelectors};
