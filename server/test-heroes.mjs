import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,updateSave,row,save,makeImperial} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Character tests must not contact production');};
const H=globalThis.SengokuHero;
function engine(snapshot){return GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isAdmin:snapshot.user.isAdmin,isSecondaryOperator:snapshot.user.isSecondaryOperator,isSento:snapshot.user.isSento,isStaff:snapshot.user.isStaff,isDeputy:snapshot.user.isDeputy,staffBase:snapshot.staffBase,maintenanceAuthority:snapshot.maintenanceAuthority,courtEstateProjection:snapshot.courtEstateProjection});}
async function current(h,p){return(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;}
async function write(h,p,snapshot,value,expected=200){return(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:snapshot.revision,save:value},expected})).data;}
async function mutate(h,p,run){const snapshot=await current(h,p),game=engine(snapshot);run(game);return write(h,p,snapshot,game.exportSnapshot());}
let passed=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);passed++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
try{
 await scope('character creation, equipment purchases and trained progress survive the real cloud roundtrip',async h=>{
  const p=await fixture(h,'育成する領主',{startCastle:'inuyama'});
  const first=await mutate(h,p,g=>{assert(g.createHero({name:'風雅',palette:'jade',face:3}).ok);assert(g.trainHero().ok);assert(g.buyHeroEquipment('weapon_02').ok);assert(g.equipHeroEquipment('weapon_02').ok);assert(g.upgradeHeroEquipment('head').ok);});
  const hero=first.save.state.hero;assert.equal(hero.name,'風雅');assert.equal(hero.inventory.head_01,1);assert.equal(hero.equipment.weapon,'weapon_02');assert(hero.xp>0);
  const fresh=(await h.api('/sync?deviceId='+p.deviceId,{token:p.token})).data;assert.deepEqual(fresh.save.state.hero,hero);assert.deepEqual(engine(fresh).state.hero,hero);
  assert.equal((await h.api('/config')).data.features.playerCharacters,true);
 });
 await scope('a cached old client cannot erase the hero and an imported rewind cannot discard earned growth',async h=>{
  const p=await fixture(h,'継承する領主',{startCastle:'kiyosu'});await mutate(h,p,g=>{g.createHero({name:'千歳'});g.trainHero();g.careHero();g.upgradeHeroEquipment('head');});
  const snapshot=await current(h,p),before=structuredClone(snapshot.save.state.hero),legacy=structuredClone(snapshot.save);delete legacy.state.hero;
  const preserved=await write(h,p,snapshot,legacy);assert.deepEqual(preserved.save.state.hero,before);
  const ready=await current(h,p),rewound=structuredClone(ready.save);rewound.state.hero.xp=0;
  const rejected=await write(h,p,ready,rewound,409);assert.equal(rejected.error.code,'HERO_PROGRESS_REWIND');assert.deepEqual(save(h,p).state.hero,before);
 });
 await scope('historical Edo characters keep their progress and expose only the warrior appearance on both maps',async h=>{
  const owner=await fixture(h,'葵の領主',{admin:true}),viewer=await fixture(h,'隣国の領主',{startCastle:'inuyama'});
  const legacy=H.create({name:'葵丸',face:3,palette:'indigo'}).hero;
  legacy.xp=240;legacy.inventory.head_01=2;
  updateSave(h,owner,s=>{s.hero=legacy;});
  const roundtrip=await mutate(h,owner,g=>{
   assert.equal(g.state.hero.equipment.weapon,'muramasa');assert.equal(g.state.hero.xp,legacy.xp);
   assert.equal(g.state.hero.inventory.head_01,2);assert(g.upgradeHeroEquipment('weapon').ok);
   assert(g.deployHero('field','azuchi').ok);
  });
  assert.equal(roundtrip.save.state.hero.inventory.muramasa,1);
  assert.deepEqual(engine(await current(h,owner)).state.hero,roundtrip.save.state.hero);
  for(const route of ['/field?limit=100','/field?view=owners&limit=100']){
   const response=(await h.api(route,{token:viewer.token})).data;
   const hero=response.heroes.find(r=>r.playerId===owner.user.id).hero;
   assert.equal(hero.role,'samurai');assert.equal(hero.modelKind,'tokugawa');
   assert.equal(hero.equipment.weapon,'muramasa');assert.equal(hero.upgrades.weapon,1);
   assert.doesNotMatch(JSON.stringify(hero),/運営|管理者|isAdmin|operator|inventory/i);
  }
 });
 await scope('untrusted character flags cannot obtain Kusanagi or publish internal operator permissions',async h=>{
  const p=await fixture(h,'武将の領主',{startCastle:'inuyama'});await mutate(h,p,g=>g.createHero({name:'尚武'}));
  const snapshot=await current(h,p),forged=structuredClone(snapshot.save);forged.state.hero.inventory.kusanagi=30;forged.state.hero.equipment.weapon='kusanagi';forged.state.hero.role='joko';forged.state.isSecondaryOperator=true;
  const prior=row(h,p).save_json;assert.equal((await write(h,p,snapshot,forged,400)).error.code,'INVALID_SAVE');assert.equal(row(h,p).save_json,prior);
  const falseGrant=structuredClone(snapshot.save);
  falseGrant.state.hero.inventory.muramasa=1;falseGrant.state.hero.equipment.weapon='muramasa';
  falseGrant.state.hero.role='tokugawa';falseGrant.state.isAdmin=true;
  assert.equal((await write(h,p,snapshot,falseGrant,400)).error.code,'INVALID_SAVE');
  assert.equal(row(h,p).save_json,prior);
  for(const mutate of [s=>s.hero.inventory.fake=0,s=>s.hero.equipment.head='weapon_01',s=>s.hero.xp=-1,s=>s.hero.deployment={surface:'field',castleId:'kiyosu',startedElapsedMs:s.worldClock.elapsedMs+1}]){
   const next=structuredClone(snapshot.save);mutate(next.state);assert.equal((await write(h,p,snapshot,next,400)).error.code,'INVALID_SAVE');assert.equal(row(h,p).save_json,prior);
  }
 });
 await scope('an authenticated appointment grants Kusanagi once and dismissal removes its exclusive use',async h=>{
  const admin=await fixture(h,'神剣を授ける運営',{admin:true}),p=await fixture(h,'公家となる領主',{startCastle:'inuyama'});
  await mutate(h,p,g=>{g.createHero({name:'瑞雲院'});g.trainHero();});const initial=save(h,p).state.hero;
  async function appoint(action){const directory=(await h.api('/admin/secondary-operator',{token:admin.token})).data;return(await h.api('/admin/secondary-operator',post(admin,{targetPlayerId:p.user.id,action,requestId:crypto.randomUUID(),expectedRevision:directory.revision}))).data;}
  await appoint('appoint');const snapshot=await current(h,p),game=engine(snapshot);assert.equal(game.getHeroStatus().role,'joko');assert.equal(game.state.hero.equipment.weapon,'kusanagi');assert.equal(game.state.hero.inventory.kusanagi,0);assert.equal(game.state.hero.xp,initial.xp);
  const deployed=await mutate(h,p,g=>{assert(g.upgradeHeroEquipment('weapon').ok);assert(g.deployHero('field','muromachi_dono').ok);});
  const publicView=(await h.api('/field?view=owners&limit=100',{token:admin.token})).data.heroes.find(r=>r.playerId===p.user.id);assert.equal(publicView.hero.role,'joko');assert.equal(publicView.hero.equipment.weapon,'kusanagi');assert.equal(publicView.hero.upgrades.weapon,1);
  const repeat=await current(h,p);assert.deepEqual(repeat.save.state.hero,deployed.save.state.hero);await mutate(h,p,g=>g.recallHero());await appoint('dismiss');const dismissed=engine(await current(h,p));assert.equal(dismissed.getHeroStatus().role,'samurai');assert(!Object.hasOwn(dismissed.state.hero.inventory,'kusanagi'));assert.equal(dismissed.state.hero.xp,initial.xp);
 });
 await scope('both public map feeds include a deployed ordinary retainer independently of castle lordship',async h=>{
  const lord=await fixture(h,'城を守る領主',{startCastle:'kiyosu'}),retainer=await fixture(h,'巡察する家臣',{startCastle:'kiyosu'});
  await mutate(h,retainer,g=>{g.createHero({name:'若鷹'});g.deployHero('field','azuchi');});
  for(const query of ['/field?limit=100','/field?view=owners&limit=100']){
   const result=(await h.api(query,{token:lord.token})).data,visible=result.heroes.find(r=>r.playerId===retainer.user.id);assert(visible);assert.equal(visible.hero.name,'若鷹');assert.deepEqual(visible.hero.deployment,{surface:'field',castleId:'azuchi',troops:0});
   assert.equal(result.targets.some(r=>r.playerId===retainer.user.id),false,'A character must not invent an attackable castle seat');
   assert.doesNotMatch(JSON.stringify(visible),/"(?:inventory|xp|bond|stamina|resources|isAdmin|isStaff|isDeputy|isSecondaryOperator|training|cared)":/);
  }
  const first=(await h.api('/field?view=owners&limit=1',{token:lord.token})).data;assert(first.nextCursor);
  const second=(await h.api('/field?view=owners&limit=1&cursor='+first.nextCursor,{token:lord.token})).data;assert.equal([...first.heroes,...second.heroes].filter(r=>r.playerId===retainer.user.id).length,1);
  await mutate(h,retainer,g=>g.recallHero());assert.equal((await h.api('/field?view=owners&limit=100',{token:lord.token})).data.heroes.length,0);
 });
 await scope('deployed heroes follow verified court membership and lineage without changing the saved patrol',async h=>{
  const admin=await fixture(h,'役職を管理する領主',{admin:true});
  const p=await fixture(h,'出陣中の領主',{startCastle:'inuyama'});
  await mutate(h,p,g=>{g.createHero({name:'明光',face:3});g.trainHero();g.upgradeHeroEquipment('head');g.deployHero('field','edo');});
  const previous=structuredClone(save(h,p).state.hero);
  async function visible(){
   const response=(await h.api('/field?view=owners&limit=100',{token:admin.token})).data;
   return response.heroes.find(hero=>hero.playerId===p.user.id)?.hero;
  }
  const ordinary=await visible();assert.equal(ordinary.role,'samurai');assert.equal(ordinary.modelKind,undefined);
  makeImperial(h,p);const royal=await visible();
  assert.equal(royal.role,'samurai');assert.equal(royal.modelKind,'court');assert.equal(royal.equipment.weapon,previous.equipment.weapon);assert.deepEqual(royal.deployment,{surface:'field',castleId:'edo',troops:0});
  assert.deepEqual(save(h,p).state.hero,previous);
  h.sql.prepare('DELETE FROM court_lineages WHERE user_id=?').run(p.user.id);
  const returned=await visible();assert.equal(returned.role,'samurai');assert.equal(returned.modelKind,undefined);
  await h.api('/admin/staff',post(admin,{targetPlayerId:p.user.id,action:'appoint',requestId:crypto.randomUUID()}));
  const appointed=await visible();assert.equal(appointed.role,'samurai');assert.equal(appointed.modelKind,'court');
  assert.deepEqual(save(h,p).state.hero,previous);
 });
 await scope('public summaries use verified imperial role and end obsolete patrols without rewriting another save',async h=>{
  const p=await fixture(h,'院の姿を持つ領主',{startCastle:'inuyama'});await mutate(h,p,g=>g.createHero({name:'雅道'}));
  // A malicious historical record is rendered with the current account role.
  updateSave(h,p,s=>{s.hero.inventory.kusanagi=30;s.hero.equipment.weapon='kusanagi';s.hero.deployment={surface:'map',castleId:'edo',startedElapsedMs:s.worldClock.elapsedMs};s.hero.role='joko';});
  const old=row(h,p).save_json,view=(await h.api('/field?view=owners&limit=100',{token:p.token})).data.heroes.find(v=>v.playerId===p.user.id);assert(view);assert.equal(view.hero.role,'samurai');assert.notEqual(view.hero.equipment.weapon,'kusanagi');assert.equal(row(h,p).save_json,old);
  h.sql.prepare("UPDATE world_clock SET base_elapsed_ms=40320000,anchor_real_ms=?,revision=revision+1 WHERE id='world-v1'").run(h.now);
  const after=(await h.api('/field?view=owners&limit=100',{token:p.token})).data;assert(!after.heroes.some(v=>v.playerId===p.user.id));assert.equal(row(h,p).save_json,old);
 });
}finally{globalThis.fetch=originalFetch;}
console.log('PASS character server: '+passed+' groups / '+calls+' API calls');
