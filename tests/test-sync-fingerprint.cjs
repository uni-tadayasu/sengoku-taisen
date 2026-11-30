'use strict';
// Persisted pending-save hashes must remain readable after a serializer change.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {load,largeSave}=require('./test-sync-snapshot-reuse.cjs');
const api=load(fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8'));
function previousFingerprint(save){
 const sorted=value=>Array.isArray(value)?value.map(sorted):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;
 const {retainerSupport,...personalState}=save.state;
 return JSON.stringify(sorted(personalState));
}
const fixtures=[
 {state:{}},
 {state:{z:undefined,b:[undefined,null,false,true,0,-0,NaN,Infinity,'葛\u{E0100}西', '\ud800'],a:{b:2,a:1}}},
 {state:{list:[,3,,{z:1,a:2}],numeric:{'10':'ten','2':'two','01':'one','4294967295':'maximum',a:4},retainerSupport:{count:2}}},
 {state:JSON.parse('{"__proto__":{"safe":true},"constructor":{"x":1},"nested":{"toString":0,"__proto__":2}}')},
 {state:{list:[new Date(0),{at:new Date(0)},[{z:3,a:4}]],nested:{toJSON:5}}},
 largeSave()
];
for(let i=0;i<100;i++)fixtures.push({state:{['key'+i]:i,records:Array.from({length:i%9},(_,index)=>({z:index,list:[index,'same'],a:{[i%2?'b':'a']:i,[i%2?'a':'b']:index}})),ids:['b','a','b'],retainerSupport:{count:i}}});
for(const fixture of fixtures){
 const before=JSON.stringify(fixture),expected=previousFingerprint(fixture);
 assert.equal(api.fingerprint(fixture),expected,'same canonical bytes as pending records from the previous release');
 assert.equal(JSON.stringify(fixture),before,'canonicalization cannot reorder or mutate the save');
}
const mutable={state:{ids:['first'],values:[{z:1,a:2}],retainerSupport:{count:1}}};
const initial=api.fingerprint(mutable);mutable.state.retainerSupport.count++;
assert.equal(api.fingerprint(mutable),initial,'household projection retains its separate revision');
mutable.state.ids.push('later');assert.notEqual(api.fingerprint(mutable),initial,'primitive-array edits are never memoized across saves');
assert.equal(api.fingerprint(mutable),previousFingerprint(mutable));
mutable.state.values[0].a=7;assert.equal(api.fingerprint(mutable),previousFingerprint(mutable),'nested edits are read afresh');
for(const invalid of [null,undefined,{}, {state:null}, {state:3}])assert.equal(api.fingerprint(invalid),'');
const cyclic={};cyclic.self=cyclic;assert.throws(()=>api.fingerprint({state:cyclic}));
console.log(`PASS ${fixtures.length} legacy fingerprint fixtures, input isolation, fresh mutations, household projection and invalid-save rejection.`);
