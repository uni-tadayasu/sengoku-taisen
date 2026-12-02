import assert from 'node:assert/strict';
import {harness,settleFieldMarch,syncFieldWriter} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
async function role(h,admin,p,action='appoint',expected=200){const state=await get(h,admin,'/admin/secondary-operator');return h.api('/admin/secondary-operator',post(admin,{action,targetPlayerId:p.user.id,expectedRevision:state.revision,requestId:crypto.randomUUID()},expected));}
async function setup(h){const admin=await fixture(h,'室町検証の運営',{admin:true}),lord=await fixture(h,'室町検証の上皇'),target=await fixture(h,'室町検証の武士',{startCastle:'inuyama'});await role(h,admin,lord);const view=(await get(h,lord,'/muromachi')).muromachi;return{admin,lord,target,termId:view.termId};}
const body=(termId,action,extra={})=>({action,termId,requestId:crypto.randomUUID(),confirmed:true,...extra});
const act=(h,p,b,expected=200)=>h.api('/muromachi/action',post(p,b.action==='ninja'?{deviceId:p.deviceId,expectedRevision:row(h,p).revision,...b}:b,expected));
const load=s=>GameEngine.fromSave(s.save,GAME_OFFICERS,{isAdmin:s.user.isAdmin,isSecondaryOperator:s.user.isSecondaryOperator,isSento:s.user.isSento,isStaff:s.user.isStaff,isDeputy:s.user.isDeputy,isCourtProtected:s.entitlements.courtProtected,staffBase:s.staffBase,maintenanceAuthority:s.maintenanceAuthority,courtEstateProjection:s.courtEstateProjection,branchAuthority:{resolvedElapsedMs:s.branchResolvedElapsedMs}});
const clock=async(h,p,change)=>{const current=(await get(h,null,'/world-clock')).clock;return(await h.api('/world-clock',{method:'PATCH',token:p.token,body:{revision:current.revision,...change}})).data.clock;};
let scopes=0,calls=0,maxBindings=0;
async function scope(name,fn){const h=harness(),batch=h.db.batch.bind(h.db);h.db.batch=statements=>{for(const s of statements){maxBindings=Math.max(maxBindings,s.params.length);assert(s.params.length<=100,'D1 bind limit');}return batch(statements);};try{await fn(h);scopes++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}

await scope('ninja follows onmyoji transfers without advancing the offline target or replacing unrelated state',async h=>{
 const {lord,target,termId}=await setup(h);updateSave(h,target,s=>{s.resources={gold:1000,rice:1000,wood:1000,stone:1000};s.troops=50000;s.command=3;for(const key of Object.keys(s.buildings))s.buildings[key]=globalThis.SENGOKU_DATA.buildings.find(b=>b.id===key).core?1:0;});
 h.now+=120000;await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}));
 const oldTarget=row(h,target),oldLord=row(h,lord);await act(h,lord,body(termId,'ninja',{targetPlayerId:target.user.id,amounts:{gold:1001,rice:0,wood:0,stone:0}}),409);assert.deepEqual(row(h,target),oldTarget);assert.deepEqual(row(h,lord),oldLord);
 const beforeTarget=save(h,target),beforeLord=save(h,lord),request=body(termId,'ninja',{targetPlayerId:target.user.id,amounts:{gold:1000,rice:0,wood:0,stone:0}});await act(h,lord,request);
 const afterTarget=save(h,target);assert.equal(afterTarget.state.resources.gold,0);assert.equal(save(h,lord).state.resources.gold,beforeLord.state.resources.gold+1000);assert.deepEqual(afterTarget.state.worldClock,beforeTarget.state.worldClock);assert.equal(afterTarget.state.troops,beforeTarget.state.troops);
 const expected=structuredClone(beforeTarget);expected.state.resources.gold=0;expected.state.log=afterTarget.state.log;expected.savedAt=afterTarget.savedAt;assert.deepEqual(afterTarget,expected,'Only the transferred resources, receipt log and save timestamp change');
 const acceptedTarget=row(h,target),acceptedLord=row(h,lord);assert((await act(h,lord,request)).data.idempotent);assert.deepEqual(row(h,target),acceptedTarget);assert.deepEqual(row(h,lord),acceptedLord);
});

await scope('ritual duration follows real time across pause and speed changes without extending its deadline',async h=>{
 const {lord,termId}=await setup(h),start=h.now;const accepted=(await act(h,lord,body(termId,'ritual'))).data;assert.equal(accepted.muromachi.ritual.expiresAt,start+600000);
 h.now+=120000;await clock(h,lord,{running:false});h.now+=120000;await clock(h,lord,{running:true,speed:2});
 const view=await get(h,lord,'/sync'),effect=view.courtEstateProjection.muromachiEffects.intervals[0];assert.equal(Date.parse(effect.expiresAt),start+600000);assert.equal(effect.startElapsedMs,0);assert.equal(effect.endElapsedMs,840000);
 h.now+=360000;assert.equal((await get(h,lord,'/muromachi')).muromachi.ritual.active,false);await act(h,lord,body(termId,'ritual'));assert.equal((await get(h,lord,'/muromachi')).muromachi.ritual.expiresAt,h.now+600000);
});

await scope('simultaneous powers do not stack, revoked terms cannot commit, and failed transfers roll back',async h=>{
 const {admin,lord,target,termId}=await setup(h);let entered=0,release;const barrier=new Promise(resolve=>release=resolve);h.beforeBatch=async statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO muromachi_requests')))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
 const attempts=await Promise.all([body(termId,'ritual'),body(termId,'ritual')].map(b=>act(h,lord,b,null)));assert.deepEqual(attempts.map(r=>r.response.status).sort(),[200,409]);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM muromachi_effects').get().n,1);
 await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}));
 const request=body(termId,'ninja',{targetPlayerId:target.user.id,amounts:{gold:10,rice:0,wood:0,stone:0}}),before=[row(h,lord),row(h,target)];h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO muromachi_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE nonexistent_muromachi_fixture SET n=1'));};await act(h,lord,request,500);assert.deepEqual([row(h,lord),row(h,target)],before);
 h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO muromachi_requests')))return;h.beforeBatch=null;h.sql.prepare('UPDATE secondary_operator_state SET term_id=?,revision=revision+1,updated_at=? WHERE id=1').run(crypto.randomUUID(),h.now);};await act(h,lord,body(termId,'suppress'),409);assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM muromachi_requests WHERE action='suppress'").get().n,0);
 await role(h,admin,lord,'dismiss');await act(h,lord,body(termId,'ritual'),403);
});

await scope('forged imports cannot acquire the role, its base, its extra facilities, or a different return home',async h=>{
 const {admin,lord,target}=await setup(h),outsider=(await h.api('/sync/lease',post(target,{deviceId:target.deviceId}))).data,forged=structuredClone(outsider.save);forged.state.home='muromachi_dono';forged.state.castles.muromachi_dono.owner=forged.state.clan;forged.state.isSecondaryOperator=true;
 assert.equal((await h.api('/sync',{method:'PUT',token:target.token,body:{deviceId:target.deviceId,revision:outsider.revision,save:forged},expected:403})).data.error.code,'MUROMACHI_ENTITLEMENT_REQUIRED');
 const own=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data,invalid=structuredClone(own.save);invalid.state.muromachiDevelopment.buildings.temple=1;await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:own.revision,save:invalid},expected:400});
 const above=structuredClone(own.save);above.state.muromachiDevelopment.buildings.farm=201;
 assert.equal((await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:own.revision,save:above},expected:400})).data.error.code,'INVALID_SAVE');
 const stale=structuredClone(own.save);delete stale.state.muromachiDevelopment;assert.equal((await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:own.revision,save:stale},expected:409})).data.error.code,'MUROMACHI_DEVELOPMENT_REFRESH_REQUIRED');
 const changed=structuredClone(own.save);changed.state.muromachiResidence.returnHome='himeji';await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:own.revision,save:changed}});assert.equal(save(h,lord).state.muromachiResidence.returnHome,'kiyosu');await role(h,admin,lord,'dismiss');assert.equal(save(h,lord).state.home,'kiyosu');
});

await scope('legacy Muromachi defense and field metadata use the current facility and fortification limits',async h=>{
 const {lord,target}=await setup(h);
 assert.equal((await get(h,lord,'/sync')).save.state.castles.muromachi_dono.level,200);
 updateSave(h,lord,s=>{s.muromachiDevelopment.buildings.keep=256;s.muromachiDevelopment.buildings.wall=256;s.castles.muromachi_dono.level=256;s.castles.muromachi_dono.wall=256;});
 const me=await get(h,lord,'/field/me');assert.equal(me.self.keepLevel,200);assert.equal(me.self.level,200);assert.equal(me.self.battleMode,'reward');assert.equal(me.self.capturable,false);
 const normalized=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data;
 assert.equal(normalized.save.state.castles.muromachi_dono.level,200);
 const excessive=structuredClone(normalized.save);excessive.state.castles.muromachi_dono.level=201;
 await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:normalized.revision,save:excessive},expected:400});
 const privateCourt=(await get(h,lord,'/muromachi')).muromachi;assert(privateCourt.facilities.every(f=>f.maxLevel===200));assert.equal(privateCourt.facilities.find(f=>f.id==='wall').level,200);
 const publicField=await get(h,null,'/field'),publicPlayer=await get(h,target,'/players/'+lord.user.id+'/profile');for(const payload of [publicField,publicPlayer])for(const key of ['isSecondaryOperator','canAdminAll','is_secondary_operator','secondary_term'])assert(!JSON.stringify(payload).includes('"'+key+'":'));
 const visible=publicField.players.find(p=>p.playerId===lord.user.id);assert(visible.cityHonors.some(h=>h.id==='retired_emperor'));assert.equal(visible.courtOffice.kind,'retired-emperor');
});

await scope('paid Muromachi upgrades above ordinary caps survive legacy staff service, upload, completion and readback',async h=>{
 const {lord}=await setup(h);updateSave(h,lord,s=>{s.muromachiDevelopment.buildings.farm=40;s.muromachiDevelopment.buildings.keep=64;s.command=11;s.staffService={baseId:'kyoto_gosho'};});
 const prior=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data,personal=structuredClone(prior.save.state.buildings);assert.equal(prior.save.state.muromachiDevelopment.buildings.farm,40);assert.equal(prior.save.state.muromachiDevelopment.buildings.keep,64);assert.equal(prior.save.state.command,11);
 const game=load(prior),started=game.upgrade('farm');assert(started.ok,started.message);
 const accepted=(await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:prior.revision,save:JSON.parse(game.exportSave())}})).data;
 const job=accepted.save.state.muromachiDevelopment.jobs.find(j=>j.id==='farm');assert.equal(job.targetLevel,41);assert.deepEqual(accepted.save.state.buildings,personal);
 h.now+=job.remainingSeconds*1000;const completed=await syncFieldWriter(h,lord);assert.equal(completed.save.state.muromachiDevelopment.buildings.farm,41);assert.equal(completed.save.state.muromachiDevelopment.jobs.length,0);assert.deepEqual(completed.save.state.buildings,personal);assert.equal((await get(h,lord,'/sync')).save.state.muromachiDevelopment.buildings.farm,41);
});

await scope('secondary operators retain the complete shared Kyoto development capability separately from their eight private facilities',async h=>{
 const {lord}=await setup(h);await get(h,lord,'/court/estate');
 const base=JSON.parse(h.sql.prepare("SELECT state_json FROM staff_base WHERE id='kyoto_gosho'").get().state_json);base.buildings.keep=16;
 h.sql.prepare("UPDATE staff_base SET state_json=?,revision=revision+1 WHERE id='kyoto_gosho'").run(JSON.stringify(base));
 await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}));
 const estate=(await get(h,lord,'/court/estate')).courtEstate,facility=globalThis.SENGOKU_DATA.buildings.find(b=>!b.core&&b.requiredKeep<=16),quote=estate.actions.find(a=>a.kind==='building'&&a.id===facility.id),privateDevelopment=save(h,lord).state.muromachiDevelopment;
 assert(quote.enabled,quote.reason);assert.equal(quote.maxLevel,32);
 const accepted=(await h.api('/court/estate/upgrade',post(lord,{kind:'building',id:facility.id,requestId:crypto.randomUUID(),deviceId:lord.deviceId,expectedRevision:row(h,lord).revision,baseRevision:estate.base.revision,accessStamp:estate.accessStamp}))).data;
 assert.equal(accepted.save.state.home,'muromachi_dono');assert.deepEqual(accepted.save.state.muromachiDevelopment,privateDevelopment);assert(accepted.courtEstate.base.jobs.some(j=>j.id===facility.id));
});

await scope('field departures and settled battles use exactly twice the ordinary public soldier attack',async h=>{
 const {admin,lord,target}=await setup(h);await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}));const troops=1000,b={requestId:crypto.randomUUID(),deviceId:lord.deviceId,expectedRevision:row(h,lord).revision,targetPlayerId:target.user.id,targetCastleId:'inuyama',troops,tactic:'balanced'};
 const departure=(await h.api('/field/attack',post(lord,b))).data,record=h.sql.prepare('SELECT payload_json FROM battle_marches WHERE id=?').get(departure.march.id),profile=JSON.parse(record.payload_json).attackProfile;assert.equal(profile.kugeMultiplier,2);await role(h,admin,lord,'dismiss',409);
 const ranks=[.9,.95,1,1.08,1.16,1.25,1.35,1.5],names=['D','C','B','A','S','SS','SSS','U'];
 const scores=profile.army.map(id=>(Math.max(...names.map((rank,i)=>profile.officerVariants.includes(id+':'+rank)?ranks[i]:0))||1)*GameEngine.officerCombatFactor(profile,id)),rankPower=profile.army.length?Math.round(scores.reduce((a,b)=>a+b,0)/profile.army.length*1000)/1000:.75;
 const ordinary=troops*(.7+.5*profile.morale/100)*(1+profile.tech.discipline*.06+profile.tech.gunnery*.05)*rankPower*(1+(profile.palaceCombatEffects?.military||0));
 const battle=await settleFieldMarch(h,lord,departure);assert.equal(battle.analysis.attackPower,Math.max(1,Math.round(ordinary*2)));assert.equal(battle.capture.captured,false);
});

await scope('a cancelled march refunds commands against the developed Muromachi keep',async h=>{
 const {admin,lord,target}=await setup(h);updateSave(h,lord,s=>{s.muromachiDevelopment.buildings.keep=256;s.command=35;});await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}));
 const departure=(await h.api('/field/attack',post(lord,{requestId:crypto.randomUUID(),deviceId:lord.deviceId,expectedRevision:row(h,lord).revision,targetPlayerId:target.user.id,targetCastleId:'inuyama',troops:1000,tactic:'balanced'}))).data;
 h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?)').run(target.user.id,admin.user.id,h.now,h.now);
 h.now+=departure.march.remainingMs;const returned=await get(h,lord,'/marches?deviceId='+lord.deviceId),receipt=returned.history.find(m=>m.id===departure.march.id);
 assert.equal(receipt.status,'cancelled');assert.equal(returned.save.state.command,28);assert.equal(receipt.battle,null);
});

console.log(JSON.stringify({ok:true,scopes,calls,maxBindings,productionRequests:0}));
