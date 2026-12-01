import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {harness,syncFieldWriter} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {fixture,appoint as appointEmperor,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';
const require=createRequire(import.meta.url),MuromachiUI=require('../muromachi.js'),CourtUI=require('../court.js');
const post=(p,body,expected=200)=>({method:'POST',token:p?.token,body,expected});
const read=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const saved=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const value=(h,p)=>JSON.parse(saved(h,p).save_json);
async function player(h,name,home='kiyosu'){
 const p=await h.session(name);p.deviceId='muromachi-'+p.user.id;
 const lease=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
 await h.api('/castles/residency/start',post(p,{deviceId:p.deviceId,revision:lease.revision,requestId:crypto.randomUUID(),castleId:home,mode:'lord',clan:'織田家',difficulty:'normal'}));return p;
}
async function setup(h){const admin=await h.session('室町殿任免の運営');await h.api('/admin/claim',post(admin,{key:h.env.SENGOKU_ADMIN_KEY}));const lord=await player(h,'室町殿の上皇'),other=await player(h,'一般武家','inuyama'),court=await player(h,'京都の公家','himeji');return{admin,lord,other,court};}
async function appoint(h,admin,lord,action='appoint'){
 const state=await read(h,admin,'/admin/secondary-operator');const body={targetPlayerId:lord.user.id,action,requestId:crypto.randomUUID(),expectedRevision:state.revision};
 return{body,...await h.api('/admin/secondary-operator',post(admin,body))};
}
const h=harness();
try{
 const {admin,lord,other,court}=await setup(h);
 await h.api('/admin/secondary-operator',{expected:401});await h.api('/admin/secondary-operator',{token:other.token,expected:403});
 const first=await appoint(h,admin,lord);assert.equal(first.data.secondaryOperator.id,lord.user.id);
 const snap=await read(h,lord,'/sync?deviceId='+lord.deviceId);assert.equal(snap.user.isSecondaryOperator,true);assert.equal(snap.user.isAdmin,false);assert.equal(snap.user.isSento,false);assert.equal(snap.user.canAdminAll,true);assert.equal(snap.entitlements.muromachiDono,true);assert.equal(snap.save.state.home,'muromachi_dono');assert.equal(snap.save.state.castles.muromachi_dono.owner,snap.save.state.clan);assert.equal(snap.user.evaluation.rankName,'正一位');assert(snap.user.cityHonors.some(h=>h.id==='retired_emperor'));
 await h.api('/admin/secondary-operator',{token:lord.token,expected:403});
 for(const path of ['/admin/moderation/bans','/admin/court/offices','/admin/staff','/admin/deputy','/court','/court/events','/court/estate','/staff/base'])await read(h,lord,path);
 const field=await read(h,lord,'/field/me');assert.equal(field.self.homeCastleId,'muromachi_dono');assert.equal(field.self.capturable,false);assert.equal(field.attack.unitType,'kuge');assert.equal(field.attack.unitName,'公家');assert.equal(field.attack.attackMultiplier,2);
 const retirement=await read(h,lord,'/court/retirement');assert.equal(retirement.retirement.base.id,'muromachi_dono');assert.equal(retirement.retirement.canOrdain,false);assert.equal(retirement.capacity.retired.count,1);assert.equal(retirement.capacity.cloistered.available,true);
 assert.equal(CourtUI.cleanRetirement(retirement).base.id,'muromachi_dono');
 const call=(await h.api('/voice/join',post(lord,{channel:'admin',muted:true}))).data;assert(call.sessionId);
 await h.api('/admin/staff',post(lord,{targetPlayerId:court.user.id,action:'appoint',requestId:crypto.randomUUID()}));
 const initial=(await read(h,lord,'/muromachi')).muromachi;assert(initial.available);assert.equal(initial.facilities.length,8);assert(initial.targets.some(t=>t.id===court.user.id&&t.courtRelated));
 assert(MuromachiUI.clean({ok:true,muromachi:initial}));assert((await read(h,lord,'/muromachi?q='+other.user.id)).muromachi.targets.some(p=>p.id===other.user.id));
 const action=async(kind,extra={},expected=200)=>{const body={action:kind,requestId:crypto.randomUUID(),termId:initial.termId,confirmed:true,...(kind==='ninja'?{deviceId:lord.deviceId,expectedRevision:saved(h,lord).revision}:{}),...extra};return{body,...await h.api('/muromachi/action',post(lord,body,expected))};};
 const ritual=await action('ritual');assert.equal(ritual.data.muromachi.ritual.expiresAt-h.now,600000);assert.equal((await h.api('/muromachi/action',post(lord,ritual.body))).data.idempotent,true);await action('ritual',{},409);
 const suppress=await action('suppress');assert.equal(suppress.data.muromachi.suppression.multiplier,.5);
 const ownEffects=(await read(h,lord,'/sync')).courtEstateProjection.muromachiEffects;assert.equal(ownEffects.intervals.length,1);assert.equal(ownEffects.intervals[0].multiplier,1.5);
 const otherEffects=(await read(h,other,'/sync')).courtEstateProjection.muromachiEffects;assert.equal(otherEffects.intervals[0].multiplier,.5);
 const courtSnap=await read(h,court,'/sync');assert(!courtSnap.courtEstateProjection?.muromachiEffects);
 await action('subjugate',{targetPlayerId:other.user.id},409);await action('subjugate',{targetPlayerId:court.user.id});assert.equal(h.sql.prepare('SELECT lord_id FROM muromachi_subjects WHERE target_id=?').get(court.user.id).lord_id,lord.user.id);
 const subject=(await read(h,court,'/me')).user;assert.equal(subject.courtRelations.suzerain.id,lord.user.id);assert((await read(h,lord,'/me')).user.courtRelations.vassals.some(p=>p.id===court.user.id));
 await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}));
 const before=[value(h,lord).state.resources.gold,value(h,other).state.resources.gold],ninja=await action('ninja',{targetPlayerId:other.user.id,amounts:{gold:20,rice:0,wood:0,stone:0}});
 assert.equal(value(h,lord).state.resources.gold,before[0]+20);assert.equal(value(h,other).state.resources.gold,before[1]-20);await h.api('/muromachi/action',post(lord,ninja.body));assert.equal(value(h,lord).state.resources.gold,before[0]+20);
 const unauthorized={...ritual.body,requestId:crypto.randomUUID()};await h.api('/muromachi/action',post(other,unauthorized,403));
 h.now+=600000;const renewed=await action('ritual');assert.equal(renewed.data.muromachi.ritual.startedAt,h.now);
 await appoint(h,admin,lord,'dismiss');assert.equal((await read(h,lord,'/me')).user.isSecondaryOperator,false);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM muromachi_subjects').get().n,0);await h.api('/muromachi/action',post(lord,{...renewed.body,requestId:crypto.randomUUID()},403));await h.api('/admin/staff',{token:lord.token,expected:403});
 const restored=await read(h,lord,'/sync');assert.equal(restored.save.state.home,'kiyosu');assert(!restored.user.cityHonors.some(h=>h.id==='retired_emperor'));
 await h.api('/voice/poll?sessionId='+call.sessionId+'&after=0',{token:lord.token,expected:410});
 console.log('PASS Muromachi appointment, exclusive home/rank/crest, capabilities, timed effects, scoped subjugation, conserved ninja transfers, retries and dismissal');
}finally{h.close();}

{
 const h=harness();try{
  const admin=await fixture(h,'独立定員を管理する運営',{admin:true}),retired=await fixture(h,'従来の上皇',{staff:true}),emperor=await fixture(h,'在位中の天皇',{staff:true}),candidate=await player(h,'新しい室町殿の候補','inuyama');
  await appointEmperor(h,retired);const n=await nominateSuccessor(h,retired,emperor);await certifySuccessor(h,admin,n.nomination);
  const state=await read(h,admin,'/admin/secondary-operator');const attempt={action:'appoint',targetPlayerId:candidate.user.id,expectedRevision:state.revision,requestId:crypto.randomUUID()};
  const denied=await h.api('/admin/secondary-operator',post(admin,attempt,409));assert.equal(denied.data.error.code,'COURT_RETIRED_EMPEROR_OCCUPIED');assert.equal((await read(h,retired,'/court/retirement')).retirement.title,'上皇');
  const old=(await read(h,retired,'/court/retirement')).retirement;await h.api('/court/retirement/ordain',post(retired,{requestId:crypto.randomUUID(),expectedRevision:old.revision,successionId:old.successionId,confirmed:true}));
  await appoint(h,admin,candidate);const capacity=(await read(h,candidate,'/court/retirement')).capacity;assert.equal(capacity.retired.count,1);assert.equal(capacity.cloistered.count,1);assert.equal(capacity.shared.limit,2);assert.equal(capacity.shared.count,2);
  assert.equal((await read(h,retired,'/court/retirement')).retirement.title,'法皇');assert.equal((await read(h,candidate,'/court/retirement')).retirement.title,'上皇');
  await appoint(h,admin,candidate,'dismiss');assert.equal((await read(h,retired,'/court/retirement')).retirement.title,'法皇');assert.equal((await read(h,retired,'/court/retirement')).capacity.retired.available,true);
  console.log('PASS independent retirement seats preserve legacy holder and keep the cloistered emperor when Muromachi appointment ends');
 }finally{h.close();}
}
