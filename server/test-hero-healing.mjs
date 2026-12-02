import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const H=globalThis.SengokuHero,route='/hero/heal';
const request=(h,p)=>({requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision});
const heal=(h,p,body=request(h,p))=>h.api(route,post(p,body,null));
const read=(h,p)=>h.api('/sync?deviceId='+p.deviceId,{token:p.token});
const write=(h,p,value)=>h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:value},expected:null});
const count=(h,p)=>h.sql.prepare("SELECT COUNT(*) AS n FROM reward_requests WHERE actor_id=? AND kind='hero_full_heal'").get(p.user.id).n;
const snap=(h,p)=>({save:row(h,p),receipts:count(h,p)});
async function character(h,p,{maxed=false,hp=0}={}){
 const s=(await read(h,p)).data,g=GameEngine.fromSave(s.save,GAME_OFFICERS,{isAdmin:s.user.isAdmin});
 assert(g.createHero({name:'回復する分身'}).ok);
 const result=await write(h,p,g.exportSnapshot());assert.equal(result.response.status,200,result.data.error?.message);
 updateSave(h,p,state=>{
  const hero=state.hero;
  if(maxed){hero.xp=H.MAX_XP;hero.bond=100;hero.inventory.muramasa=H.MAX_UPGRADE;for(const slot of H.slots.slice(1)){hero.equipment[slot]=slot+'_08';hero.inventory[hero.equipment[slot]]=H.MAX_UPGRADE;}}
  hero.hp=hp;
 });
}
let checks=0,calls=0;
async function test(name,run){const h=harness();try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}

await test('level 100 heals 1052 to 6697 for 5645 rice only, with persistent HP and idempotent receipt',async h=>{
 const p=await fixture(h,'全回復の江戸領主',{admin:true});await character(h,p,{maxed:true,hp:1052});
 updateSave(h,p,s=>{s.resources={gold:0,rice:5645,wood:0,stone:0};s.command=0;s.hero.stamina=0;});
 const before=save(h,p),body=request(h,p),result=await heal(h,p,body);
 assert.equal(result.response.status,200,result.data.error?.message);
 assert.deepEqual(result.data.healing,{requestId:body.requestId,hpBefore:1052,hpAfter:6697,recoveredHp:5645,riceCost:5645,idempotent:false});
 assert.equal(result.data.save.state.hero.hp,6697);assert.deepEqual(result.data.save.state.resources,{gold:0,rice:0,wood:0,stone:0});
 for(const key of ['command','magatama','troops'])assert.equal(result.data.save.state[key],before.state[key],key);
 for(const key of ['xp','bond','stamina','troops','inventory','equipment'])assert.deepEqual(result.data.save.state.hero[key],before.state.hero[key],key);
 assert.equal(result.data.revision,body.expectedRevision+1);assert.equal(result.data.save.state.hero.revision,before.state.hero.revision+1);
 const committed=snap(h,p),replay=await heal(h,p,body);assert.equal(replay.response.status,200);assert.equal(replay.data.healing.idempotent,true);assert.deepEqual(snap(h,p),committed);
 const loaded=(await read(h,p)).data;assert.equal(loaded.save.state.hero.hp,6697);assert.equal(loaded.save.state.resources.rice,0);
 assert.equal((await h.api('/config')).data.features.heroFullRecovery,true);
});

await test('an ordinary exhausted character can heal; insufficient rice and full health never debit anything',async h=>{
 const p=await fixture(h,'通常の全回復',{startCastle:'kiyosu'});await character(h,p);
 const max=H.health(save(h,p).state.hero,'samurai').max;
 updateSave(h,p,s=>{s.resources.rice=max-1;});let before=snap(h,p),result=await heal(h,p);
 assert.equal(result.response.status,409);assert.equal(result.data.error.code,'HERO_HEAL_RICE_REQUIRED');assert.deepEqual(snap(h,p),before);
 updateSave(h,p,s=>{s.resources.rice=max;});result=await heal(h,p);assert.equal(result.response.status,200,result.data.error?.message);
 assert.equal(result.data.save.state.hero.hp,max);assert.equal(result.data.save.state.resources.rice,0);
 before=snap(h,p);result=await heal(h,p);assert.equal(result.response.status,409);assert.equal(result.data.error.code,'HERO_HP_FULL');assert.deepEqual(snap(h,p),before);
});

await test('missing hero, deployed hero, wrong device, stale revision and forged amounts are rejected without changes',async h=>{
 const p=await fixture(h,'拒否確認',{startCastle:'inuyama'});let before=snap(h,p),result=await heal(h,p);
 assert.equal(result.data.error.code,'HERO_REQUIRED');assert.deepEqual(snap(h,p),before);
 await character(h,p);const ready=request(h,p);
 for(const patch of [{deviceId:'other-device'},{expectedRevision:ready.expectedRevision-1},{riceCost:0},{hp:999999},{expectedRevision:1.5}]){
  before=snap(h,p);result=await heal(h,p,{...ready,requestId:crypto.randomUUID(),...patch});assert(result.response.status>=400&&result.response.status<500);assert.deepEqual(snap(h,p),before);
 }
 updateSave(h,p,s=>{s.hero.deployment={surface:'field',castleId:'edo',startedElapsedMs:0};});before=snap(h,p);result=await heal(h,p);
 assert.equal(result.data.error.code,'HERO_DEPLOYED');assert.deepEqual(snap(h,p),before);
});

await test('a replay after Muramasa returns the latest HP without undoing the curse or charging rice again',async h=>{
 const p=await fixture(h,'回復再送の江戸',{admin:true}),target=await fixture(h,'呪い対象',{startCastle:'kiyosu'});await character(h,p,{maxed:true,hp:0});
 const body=request(h,p),first=await heal(h,p,body);assert.equal(first.response.status,200,first.data.error?.message);
 const curse=(await h.api('/edo/muramasa',post(p,{...request(h,p),targetPlayerId:target.user.id}))).data;
 assert.equal(curse.save.state.hero.hp,3348);const committed=snap(h,p);
 const replay=await heal(h,p,body);assert.equal(replay.response.status,200);assert.equal(replay.data.healing.hpAfter,6697);assert.equal(replay.data.healing.idempotent,true);
 assert.equal(replay.data.save.state.hero.hp,3348);assert.deepEqual(snap(h,p),committed);
 const collision=await heal(h,p,{...request(h,p),requestId:curse.muramasa.requestId});assert.equal(collision.data.error.code,'REQUEST_ID_REUSED');assert.deepEqual(snap(h,p),committed);
});

await test('overlapping new heals for the same saved revision charge once',async h=>{
 const p=await fixture(h,'重複全回復',{startCastle:'kiyosu'});await character(h,p);
 const before=save(h,p),max=H.health(before.state.hero,'samurai').max,body=request(h,p);let entered=0,resume;
 const barrier=new Promise(resolve=>{resume=resolve;});
 h.beforeBatch=async statements=>{if(!statements.some(s=>/INSERT INTO reward_requests/.test(s.sql)))return;if(++entered===2){h.beforeBatch=null;resume();}await barrier;};
 const results=await Promise.all([heal(h,p,body),heal(h,p,{...body,requestId:crypto.randomUUID()})]);
 assert.deepEqual(results.map(r=>r.response.status).sort(),[200,409]);assert.equal(count(h,p),1);
 assert.equal(save(h,p).state.hero.hp,max);assert.equal(save(h,p).state.resources.rice,before.state.resources.rice-max);
});

await test('an intervening HP or rice edit prevents both recovery and the debit',async h=>{
 const p=await fixture(h,'全回復競合',{startCastle:'kiyosu'});await character(h,p);let edited;
 const body=request(h,p);
 h.beforeBatch=statements=>{if(!statements.some(s=>/INSERT INTO reward_requests/.test(s.sql)))return;h.beforeBatch=null;updateSave(h,p,s=>{s.resources.rice=1;s.hero.hp=1;});edited=row(h,p);};
 const result=await heal(h,p,body);assert.equal(result.response.status,409);assert.equal(result.data.error.code,'HERO_HEAL_CHANGED');assert.deepEqual(row(h,p),edited);assert.equal(count(h,p),0);
});

await test('a failing transaction rolls back HP, rice and receipt so the same request may safely retry',async h=>{
 const p=await fixture(h,'全回復ロールバック',{startCastle:'kiyosu'});await character(h,p);const before=snap(h,p),body=request(h,p);
 h.beforeBatch=statements=>{if(!statements.some(s=>/INSERT INTO reward_requests/.test(s.sql)))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_hero_heal_table SET value=1'));};
 let result=await heal(h,p,body);assert.equal(result.response.status,500);assert.deepEqual(snap(h,p),before);
 result=await heal(h,p,body);assert.equal(result.response.status,200,result.data.error?.message);assert.equal(result.data.healing.idempotent,false);assert.equal(count(h,p),1);
});

await test('reloaded heals stay full across cloud saves and direct HP increases are not accepted as payment',async h=>{
 const p=await fixture(h,'保存する全回復',{startCastle:'kiyosu'});await character(h,p);
 const forged=save(h,p);forged.state.hero.hp=H.health(forged.state.hero,'samurai').max;forged.state.hero.revision++;
 let result=await write(h,p,forged);assert.equal(result.response.status,200);assert.equal(result.data.save.state.hero.hp,0);
 result=await heal(h,p);assert.equal(result.response.status,200,result.data.error?.message);const full=result.data.save.state.hero.hp,rice=result.data.save.state.resources.rice;
 const loaded=(await read(h,p)).data;result=await write(h,p,loaded.save);assert.equal(result.response.status,200,result.data.error?.message);assert.equal(result.data.save.state.hero.hp,full);assert.equal(result.data.save.state.resources.rice,rice);
});

await test('pre-heal saves cannot restore rice even with a current transport revision or a missing hero',async h=>{
 const p=await fixture(h,'古い回復前の保存',{startCastle:'kiyosu'});await character(h,p);
 const old=save(h,p),accepted=await heal(h,p);assert.equal(accepted.response.status,200,accepted.data.error?.message);
 assert.equal(accepted.data.save.state.hero.healingSequence,1);const committed=snap(h,p);
 for(const change of [s=>{},s=>{delete s.state.hero;},s=>{s.state.hero.healingSequence=0;},s=>{s.state.hero.healingSequence=2;}]){
  const stale=structuredClone(old);change(stale);const result=await write(h,p,stale);
  assert.equal(result.response.status,409);assert.equal(result.data.error.code,'HERO_HEAL_REFRESH_REQUIRED');assert.deepEqual(snap(h,p),committed);
 }
 const oldClient=structuredClone(accepted.data.save);delete oldClient.state.hero.healingSequence;
 const missing=await write(h,p,oldClient);assert.equal(missing.data.error.code,'HERO_HEAL_REFRESH_REQUIRED');assert.deepEqual(snap(h,p),committed);
 const latest=(await read(h,p)).data;const next=await write(h,p,latest.save);assert.equal(next.response.status,200,next.data.error?.message);
 assert.equal(next.data.save.state.hero.healingSequence,1);assert.equal(next.data.save.state.resources.rice,accepted.data.save.state.resources.rice);
});

await test('training, care, equipment changes and patrols continue normally after authoritative recovery',async h=>{
 const p=await fixture(h,'回復後の育成',{startCastle:'kiyosu'});await character(h,p);
 const healed=await heal(h,p);assert.equal(healed.response.status,200,healed.data.error?.message);
 const loaded=(await read(h,p)).data,g=GameEngine.fromSave(loaded.save,GAME_OFFICERS);
 assert(g.trainHero().ok);assert(g.careHero().ok);assert(g.upgradeHeroEquipment('head').ok);
 assert(g.buyHeroEquipment('weapon_02').ok);assert(g.equipHeroEquipment('weapon_02').ok);
 assert(g.deployHero('map','kiyosu').ok);assert(g.recallHero().ok);
 assert.equal(g.state.hero.healingSequence,1);
 const value=g.exportSnapshot(),result=await write(h,p,value);assert.equal(result.response.status,200,result.data.error?.message);
 assert.equal(result.data.save.state.hero.healingSequence,1);assert.deepEqual(result.data.save.state.resources,value.state.resources);
 const final=(await read(h,p)).data;assert.equal(final.save.state.hero.healingSequence,1);assert.deepEqual(final.save.state.hero,result.data.save.state.hero);
});
console.log('PASS authoritative full healing: '+checks+' groups / '+calls+' API calls');
