/* Optional argv[2]: previous app.js. Measures filtering only, not page load or FPS. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {SengokuEngine:E}=require('../engine.js'),{officers}=require('./audit-economy.cjs');
const game=new E({officers,seed:754}),rows=game.officerViews(officers.map(row=>row.id));
const skillNames={commander:'総大将',cavalry:'騎馬戦法',infantry:'槍働き',ranged:'弓鉄砲',strategist:'軍略',administrator:'内政手腕',farmer:'農政',merchant:'商才',engineer:'普請巧者',medic:'救護'};
const options={q:'徳川',clan:'all',rank:'all',ownership:'all',sort:'lead',direction:'desc',skill:'all',assignment:'all'};
function load(file){
 const source=fs.readFileSync(file,'utf8'),start=source.indexOf('  function filterOfficerList('),end=source.indexOf('\n  function ',start+1);
 assert(start>=0&&end>start);
 const c={game,state:()=>game.state,skillNames,normalizations:0};vm.createContext(c);
 vm.runInContext("const originalNormalize=String.prototype.normalize;String.prototype.normalize=function(...args){normalizations++;return originalNormalize.apply(this,args);};"+source.slice(start,end),c);return c;
}
const current=load(path.resolve(__dirname,'../app.js')),previous=process.argv[2]?load(path.resolve(process.argv[2])):null;
const queries=['徳川','武','武田','救護','伊達','東海',''];
const read=c=>queries.forEach(q=>c.filterOfficerList(rows,{...options,q}));
if(previous)for(const q of queries)assert.deepEqual(Array.from(current.filterOfficerList(rows,{...options,q}),o=>o.id),Array.from(previous.filterOfficerList(rows,{...options,q}),o=>o.id));
for(let i=0;i<60;i++){read(current);if(previous)read(previous);}
const trials=9,iterations=300,samples={before:[],after:[]};
function sample(c){const start=performance.now();for(let i=0;i<iterations;i++)read(c);return(performance.now()-start)/iterations;}
for(let trial=0;trial<trials;trial++)for(const key of trial%2?['after','before']:['before','after']){const c=key==='before'?previous:current;if(c)samples[key].push(sample(c));}
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)],afterMs=median(samples.after),beforeMs=previous?median(samples.before):null;
function work(c){c.normalizations=0;for(let i=0;i<60;i++)c.filterOfficerList(rows,options);return c.normalizations;}
const afterNormalizations=work(current),beforeNormalizations=previous?work(previous):null;
console.log(JSON.stringify({scenario:{officers:rows.length,queries,trials,iterationsPerTrial:iterations,unit:'milliseconds/seven-query-sequence',comparison:'Same officer views; alternating warmed samples in local Node; excludes view creation, DOM, network and device FPS.'},measurement:{...(previous?{beforeMs}:{}),afterMs,...(previous?{reductionPercent:100*(1-afterMs/beforeMs)}:{})},repeatedSearches:{queries:60,...(previous?{beforeNormalizations}:{}),afterNormalizations,...(previous?{normalizationReductionPercent:100*(1-afterNormalizations/beforeNormalizations)}:{})}},null,2));
