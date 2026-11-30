/* Compare client-only reads with a previous checkout. No production requests. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {performance}=require('node:perf_hooks');
const {load,largeSave}=require('../tests/test-sync-snapshot-reuse.cjs');
const root=path.resolve(__dirname,'..'),baseline=process.argv[2]&&path.resolve(process.argv[2]);
if(!baseline)throw Error('Pass the absolute path to a previous checkout containing cloud-sync.js and territory-owners.js.');
const read=(directory,file)=>fs.readFileSync(path.join(directory,file),'utf8');
const previousSync=load(read(baseline,'cloud-sync.js')),currentSync=load(read(root,'cloud-sync.js'));
function owners(directory){const scope={console,JSON,Date,module:{exports:{}}};vm.runInNewContext(read(directory,'territory-owners.js'),scope);return scope.module.exports;}
const previousOwners=owners(baseline),currentOwners=owners(root);
const save=largeSave();assert.equal(currentSync.fingerprint(save),previousSync.fingerprint(save));
function paired(before,after,iterations){
 for(let i=0;i<30;i++){before();after();}
 const values={before:[],after:[]},run=(name,operation)=>{const start=performance.now();for(let i=0;i<iterations;i++)operation();values[name].push((performance.now()-start)/iterations);};
 for(let trial=0;trial<9;trial++){if(trial%2){run('after',after);run('before',before);}else{run('before',before);run('after',after);}}
 const median=list=>list.sort((a,b)=>a-b)[Math.floor(list.length/2)],beforeMs=median(values.before),afterMs=median(values.after);
 return{beforeMs,afterMs,reductionPercent:100*(1-afterMs/beforeMs)};
}
async function directory(api){
 const castles=Array.from({length:128},(_,i)=>({castleId:'castle_'+i,available:true,lord:null}));
 const targets=castles.flatMap(({castleId},i)=>Array.from({length:8},(_,owner)=>({playerId:'u_'+owner,name:'公開領主 '+owner,avatarVersion:null,appearance:{frame:'gold',nameEffect:'glow',emblem:'crane'},holdingKind:'territory',homeCastleId:'home_'+owner,targetCastleId:castleId,relationship:owner?'other':'allied'})));
 const view=api.createController({getContext:()=>({playerId:'u_self',epoch:1}),loadDirectory:async()=>({revision:1,castles}),requestField:async()=>({ok:true,targets,nextCursor:null,ownersIncludeTerritories:true})});
 await view.ensure();return view;
}
(async()=>{
 const oldView=await directory(previousOwners),newView=await directory(currentOwners);
 for(let i=0;i<128;i++)assert.equal(JSON.stringify(newView.read('castle_'+i)),JSON.stringify(oldView.describe('castle_'+i)));
 const result={scenario:{comparison:'same synthetic save and public owners; alternating paired samples; local Node VM; no live requests',saveBytes:Buffer.byteLength(JSON.stringify(save)),castles:128,ownersPerCastle:8,trials:9,unit:'milliseconds/operation'},measurements:{
  saveFingerprint:paired(()=>previousSync.fingerprint(save),()=>currentSync.fingerprint(save),250),
  ownershipMap128:paired(()=>{for(let i=0;i<128;i++)oldView.describe('castle_'+i);},()=>{for(let i=0;i<128;i++)newView.read('castle_'+i);},100)
 }};
 console.log(JSON.stringify(result,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
