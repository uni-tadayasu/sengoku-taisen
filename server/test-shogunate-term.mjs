import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {harness} from './test-support.mjs';
import {readPalaceControl} from './shogunate.js';
import {SHOGUNATE_TERM_MS,shogunateExpiresAt,isShogunateActive} from './shogunate-term.js';

// Full local API checks with a controlled server clock and isolated SQLite.
const DAY=86400000,ROOT='/shogunate/governance';
const browser={window:{}};
vm.runInNewContext(readFileSync(new URL('../shogunate.js',import.meta.url),'utf8').replace('global.SengokuShogunate={','global.__termValidation={cleanData};global.SengokuShogunate={'),browser);
const validator=browser.window.__termValidation;
const post=(p,body,expected=200)=>({method:'POST',token:p.token,body,expected});
const id=prefix=>prefix+crypto.randomUUID().replaceAll('-','');
const saved=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const ledger=(h,p)=>h.sql.prepare('SELECT * FROM shogunate_governance_accounts WHERE user_id=?').get(p.user.id);
const records=async(h,p)=>{
 const value=(await h.api('/shogunate',{token:p.token})).data.shogunate;
 assert(validator.cleanData(value),'The real record UI must accept the API deadline');return value;
};
const government=async(h,p)=>(await h.api(ROOT,{token:p.token})).data.governance;
const lease=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
let checks=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function player(h){
 const p=await h.session('実時間幕府の検証');p.deviceId=id('term-device-');
 const l=await lease(h,p),save=h.fresh();
 save.state.worldClock={id:l.clock.id,elapsedMs:l.clock.elapsedMs};save.state.turn=Math.floor(l.clock.elapsedMs/60000);save.state.realtime.elapsed=l.clock.elapsedMs%60000/1000;
 Object.assign(save.state.resources,{gold:100000,rice:100000,wood:100000,stone:100000});
 await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:l.revision,save}});
 h.sql.exec('UPDATE world_clock SET running=0');return p;
}
function grant(h,p,{openedAt=h.now}={}){
 const rightId=id('sg_');h.sql.prepare("INSERT INTO shogunate_rights(id,user_id,source_type,source_id,title,earned_at,opened_at,government_name) VALUES(?,?,'event',?,'実時間の天下統一',?,?,?)").run(rightId,p.user.id,id('term-event-'),openedAt??h.now,openedAt,openedAt==null?null:'実時間幕府');return rightId;
}
async function dutyBody(h,p){const g=await government(h,p);return{kind:'duty',targetId:'audience',day:g.calendar.day,governanceRevision:g.revision,deviceId:p.deviceId,expectedRevision:saved(h,p).revision,requestId:crypto.randomUUID()};}

assert.equal(SHOGUNATE_TERM_MS,15*DAY);
assert.equal(shogunateExpiresAt(null),null);
assert.equal(shogunateExpiresAt(0),15*DAY);
assert.equal(isShogunateActive(1000,999),false);
assert.equal(isShogunateActive(1000,1000+15*DAY-1),true);
assert.equal(isShogunateActive(1000,1000+15*DAY),false);

await scope('game-calendar advances and pauses cannot change the fifteen-real-day term',async h=>{
 const p=await player(h),openedAt=h.now,rightId=grant(h,p);
 let v=await records(h,p);assert.equal(v.current.id,rightId);assert.equal(v.current.expiresAt,openedAt+15*DAY);
 h.now+=DAY;h.sql.prepare('UPDATE world_clock SET base_elapsed_ms=?,anchor_real_ms=?,revision=revision+1').run(672*60000*25,h.now);
 v=await records(h,p);assert.equal(v.current.id,rightId);assert.equal(v.current.expiresAt,openedAt+15*DAY);
 assert.equal((await government(h,p)).government.expiresAt,v.current.expiresAt);
 h.now=openedAt+15*DAY-1;assert.equal((await records(h,p)).current.id,rightId);assert((await government(h,p)).available);
 h.now++;v=await records(h,p);assert.equal(v.current,null);assert.equal((await government(h,p)).available,false);
 assert.equal(v.rights.find(row=>row.id===rightId).openedAt,openedAt);assert.equal(v.rights.find(row=>row.id===rightId).expiresAt,h.now);
 assert.equal(h.sql.prepare('SELECT opened_at FROM shogunate_rights WHERE id=?').get(rightId).opened_at,openedAt);
});

await scope('Kyoto control ends at the same real deadline without deleting the historical control record',async h=>{
 const p=await player(h),openedAt=h.now,rightId=grant(h,p);
 h.sql.prepare("INSERT INTO shogunate_palace_control(castle_id,right_id,controller_id,government_name,controlled_at) VALUES('kyoto_gosho',?,?,?,?)").run(rightId,p.user.id,'実時間幕府',openedAt);
 h.now=openedAt+15*DAY-1;assert.equal((await readPalaceControl(h.db)).rightId,rightId);
 h.now++;assert.equal(await readPalaceControl(h.db),null);assert.equal((await records(h,p)).palaceControl,null);
 assert.equal(h.sql.prepare('SELECT right_id FROM shogunate_palace_control').get().right_id,rightId);
});

await scope('a valid last-millisecond duty retries after expiry while new duties cannot spend or reward',async h=>{
 const p=await player(h),openedAt=h.now;grant(h,p);h.now=openedAt+15*DAY-1;await lease(h,p);
 const body=await dutyBody(h,p),first=(await h.api(ROOT+'/action',post(p,body))).data;
 assert.equal(first.idempotent,false);const state=saved(h,p).save_json,progress=ledger(h,p).data_json;
 h.now++;
 const replay=(await h.api(ROOT+'/action',post(p,body))).data;assert.equal(replay.idempotent,true);assert.deepEqual(replay.receipt,first.receipt);assert.equal(replay.governance.available,false);
 const blocked=(await h.api(ROOT+'/action',post(p,{...body,requestId:crypto.randomUUID(),targetId:'inspection'},409))).data;
 assert.equal(blocked.error.code,'SHOGUNATE_REQUIRED');assert.equal(saved(h,p).save_json,state);assert.equal(ledger(h,p).data_json,progress);
 assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM shogunate_governance_requests').get().n,1);
});

await scope('a term expiring during preparation rejects before changing resources or government progress',async h=>{
 const p=await player(h),openedAt=h.now;grant(h,p);h.now=openedAt+15*DAY-1;await lease(h,p);
 const body=await dutyBody(h,p),before=saved(h,p).save_json;
 h.beforeStatement=sql=>{if(sql.startsWith('SELECT * FROM shogunate_governance_accounts')){h.beforeStatement=null;h.now++;}};
 const blocked=(await h.api(ROOT+'/action',post(p,body,409))).data;
 assert.equal(blocked.error.code,'SHOGUNATE_REQUIRED');assert.equal(saved(h,p).save_json,before);assert.equal(ledger(h,p),undefined);
 assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM shogunate_governance_requests').get().n,0);
});

await scope('approval waiting time is separate and automatic opening starts the term at its recorded deadline',async h=>{
 const p=await player(h),rightId=grant(h,p,{openedAt:null});
 const first=(await h.api('/shogunate/open',post(p,{rightId,requestId:crypto.randomUUID()}))).data;
 assert.equal(first.shogunate.current,null);assert.equal(first.shogunate.rights.find(row=>row.id===rightId).expiresAt,null);
 h.now=first.receipt.deadlineAt;let v=await records(h,p);assert.equal(v.current.openedAt,h.now);assert.equal(v.current.expiresAt,h.now+15*DAY);
 h.now+=15*DAY;v=await records(h,p);assert.equal(v.current,null);assert.equal(v.rights.find(row=>row.id===rightId).approvalStatus,'expired');assert.equal(v.palaceControl,null);
});

await scope('opening another earned government preserves established development after a term ends',async h=>{
 const p=await player(h),openedAt=h.now;grant(h,p);
 const body=await dutyBody(h,p);await h.api(ROOT+'/action',post(p,body));const progress=ledger(h,p).data_json;
 h.now=openedAt+15*DAY;assert.equal((await government(h,p)).available,false);const rightId=grant(h,p);
 const next=await government(h,p);assert.equal(next.available,true);assert.equal(next.government.id,rightId);assert.equal(next.renown.points,10);assert.equal(ledger(h,p).data_json,progress);
});
console.log(`${checks} real-time shogunate term scenarios / ${calls} isolated API calls passed.`);
