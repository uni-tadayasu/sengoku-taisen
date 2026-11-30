'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {officers}=require('../tools/audit-economy.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
function declaration(name){const start=source.indexOf('  function '+name+'('),end=source.indexOf('\n  function ',start+1);assert(start>=0&&end>start);return source.slice(start,end);}
function fixture(){
 const game=new E({officers,seed:754}),skillNames={commander:'総大将',cavalry:'騎馬戦法',infantry:'槍働き',ranged:'弓鉄砲',strategist:'軍略',administrator:'内政手腕',farmer:'農政',merchant:'商才',engineer:'普請巧者',medic:'救護'};
 const context={game,skillNames,state:()=>game.state,normalizations:0};vm.createContext(context);
 vm.runInContext("const originalNormalize=String.prototype.normalize;String.prototype.normalize=function(...args){normalizations++;return originalNormalize.apply(this,args);};"+declaration('filterOfficerList'),context);
 const defaults={q:'',clan:'all',rank:'all',ownership:'all',sort:'lead',direction:'desc',skill:'all',assignment:'all'};
 return{game,context,read:(options={},list=game.officerViews(officers.map(row=>row.id)))=>context.filterOfficerList(list,{...defaults,...options})};
}
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}

test('repeated searches normalize only the new query, while fresh ability views remain current',()=>{
 const f=fixture(),options={q:'徳川'};
 const expected=Array.from(f.read(options),row=>row.id);assert(expected.length>0);
 f.context.normalizations=0;
 for(let i=0;i<60;i++)assert.deepEqual(Array.from(f.read(options),row=>row.id),expected);
 assert.equal(f.context.normalizations,60,'the roster text is reused across new officer-view objects');
 const id=expected[0];f.game._grantOfficerVariant(id,'SS');
 const row=f.read(options).find(row=>row.id===id);assert.equal(row.rank,f.game.officer(id).rank);assert.equal(row.valor,f.game.officer(id).valor);
});

test('names, clans, region and skill labels are reindexed immediately, including same-length edits',()=>{
 const f=fixture(),row={...f.game.officer(officers[0].id),name:'ＡＢＣ 德川',clan:'徳川家',region:'東海',skill:'medic',skillName:'回復'};
 assert.equal(f.read({q:'abc 徳川',clan:'德川家'},[row]).length,1);
 row.name='伊達政宗';assert.equal(f.read({q:'abc 徳川'},[row]).length,0);assert.equal(f.read({q:'伊達政宗'},[row]).length,1);
 row.clan='伊達家';assert.equal(f.read({clan:'徳川家'},[row]).length,0);assert.equal(f.read({clan:'伊達家'},[row]).length,1);
 row.region='奥羽';assert.equal(f.read({q:'東海'},[row]).length,0);assert.equal(f.read({q:'奥羽'},[row]).length,1);
 row.skillName='仙術';assert.equal(f.read({q:'回復'},[row]).length,0);assert.equal(f.read({q:'仙術'},[row]).length,1);
 f.context.skillNames.medic='治療';assert.equal(f.read({q:'救護'},[row]).length,0);assert.equal(f.read({q:'治療'},[row]).length,1);
 row.skill='commander';assert.equal(f.read({q:'治療'},[row]).length,0);assert.equal(f.read({q:'総大将'},[row]).length,1);
});

test('text reuse never caches holdings, assignments, ownership or permissions',()=>{
 const f=fixture(),id=f.game.state.officers[0],query=f.game.officer(id).name;
 f.read({q:query});f.game.state.army=[id];
 assert(f.read({q:query,assignment:'army'}).some(row=>row.id===id));
 f.game.state.army=[];assert(!f.read({q:query,assignment:'army'}).some(row=>row.id===id));
 f.game.state.governors={farm:id};assert(f.read({q:query,assignment:'governor'}).some(row=>row.id===id));
 f.game.state.governors={};f.game.state.branches=[{commanders:[id]}];assert(f.read({q:query,assignment:'branch'}).some(row=>row.id===id));
 assert(!f.read({q:query,assignment:'idle'}).some(row=>row.id===id));
 f.game.state.branches=[];f.game.state.officers=[];f.game.state.officerVariants=[];assert(!f.read({q:query,ownership:'owned'}).some(row=>row.id===id));
 f.game.setAdminAccess(true);f.read({q:'德川'});f.game.setAdminAccess(false);assert.deepEqual(Array.from(f.read({q:'徳川'}),row=>row.variantOwned),Array.from(f.read({q:'德川'}),row=>row.variantOwned));
});

test('Japanese name order, numeric ties and null rows match localeCompare without mutating inputs',()=>{
 const f=fixture(),rows=f.game.officerViews(officers.map(row=>row.id)),before=structuredClone(rows);
 const choices=['lead','valor','intellect','politics','total','rarity','name'];
 for(const sort of choices)for(const direction of ['asc','desc']){
  const sign=direction==='asc'?1:-1,value=row=>sort==='rarity'?D.ranks.indexOf(row.rank):sort==='total'?row.lead+row.valor+row.intellect+row.politics:Number(row[sort])||0;
  const expected=rows.slice().sort((a,b)=>(sort==='name'?a.name.localeCompare(b.name,'ja'):value(a)-value(b))*sign||a.name.localeCompare(b.name,'ja')||String(a.id).localeCompare(String(b.id)));
  assert.deepEqual(Array.from(f.read({sort,direction},[null,...rows]),row=>row.id),expected.map(row=>row.id));
 }
 assert.deepEqual(rows,before);
});

test('text index stays bounded even if a replacement catalog supplies many identifiers',()=>{
 const f=fixture(),row=f.game.officer(officers[0].id),rows=Array.from({length:2000},(_,i)=>({...row,id:'replacement_'+i,name:'領主'+i}));
 assert.equal(f.read({q:'領主'},rows).length,2000);assert(f.context.filterOfficerList.searchIndex.size<=512);
 assert.equal(f.read({q:'領主0'},[rows[0]]).length,1);
});

test('simple ID reads use the native ID index while compound selectors keep CSS semantics',()=>{
 const line=source.split('\n').find(line=>line.startsWith('  const $ = '));assert(line);
 const calls=[],document={getElementById(id){calls.push(['id',id]);return id==='found'?'node':null;},querySelector(selector){calls.push(['css',selector]);return'compound';}};
 const c={document};vm.createContext(c);vm.runInContext(line+'\nthis.lookup=$;',c);
 assert.equal(c.lookup('#found'),'node');assert.equal(c.lookup('#missing'),null);
 for(const selector of ['#modal [data-action]','.panel','[data-action]','#one,#two','#one\\:two'])assert.equal(c.lookup(selector),'compound');
 assert.deepEqual(calls.slice(0,2),[['id','found'],['id','missing']]);assert(calls.slice(2).every(row=>row[0]==='css'));
});

console.log(`${checks} search work/current-state checks passed.`);
