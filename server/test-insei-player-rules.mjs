import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count} from './test-court-support.mjs';
import {initialInseiAccount} from './insei-catalog.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {attachWorldRulesContext} from './insei-world-rules.js';
import {playerNameKey} from './player-names.js';

const ROOT='/insei/rules',TEXT='兵糧生産を2倍にする。研究費を無料にする。';
const account=(h,p)=>h.sql.prepare('SELECT * FROM insei_accounts WHERE user_id=?').get(p.user.id);
const authority=(h,p)=>JSON.parse(account(h,p).data_json).authority;
const isInterpretation=ss=>ss.some(s=>s.sql.includes('INSERT INTO insei_interpretation_requests'));
const isAdoption=ss=>ss.some(s=>s.sql.includes('INSERT INTO insei_world_rule_requests'));
const get=(h,p)=>h.api('/sync?deviceId='+p.deviceId,{token:p.token}).then(r=>r.data);
const view=(h,p,target=null)=>h.api(ROOT+(target?'?targetPlayerId='+target.user.id:''),{token:p.token}).then(r=>r.data.worldRules);
const targetState=(h,p)=>h.sql.prepare('SELECT * FROM insei_player_rule_state WHERE target_user_id=?').get(p.user.id);
const clone=value=>JSON.parse(JSON.stringify(value));
const ledgers=h=>['insei_world_rule_state','insei_world_rule_requests','insei_world_rule_events','insei_world_rule_plans','insei_player_rule_events','insei_player_rule_state'].map(table=>h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
function interpretBody(h,p,text=TEXT,target=null){return{contractVersion:1,text,requestId:crypto.randomUUID(),governanceRevision:account(h,p).revision,successionId:p.term,confirmed:true,...(target?{targetPlayerId:target.user.id}:{})};}
const interpret=(h,p,text=TEXT,target=null,expected=200)=>h.api(ROOT+'/interpret',post(p,interpretBody(h,p,text,target),expected));
function adoptBody(h,p,q){return{contractVersion:2,text:q.text,interpretationRequestId:q.interpretationRequestId,quoteToken:q.quoteToken,expectedRulesRevision:q.expectedRulesRevision,successionId:q.successionId,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,...(q.target?{targetPlayerId:q.target.id}:{})};}
async function adopt(h,p,text=TEXT,target=null){const q=(await interpret(h,p,text,target)).data.interpretation;assert(q.canApply,JSON.stringify(q));return h.api(ROOT+'/adopt',post(p,adoptBody(h,p,q)));}
async function setup(h){
 const holder=await fixture(h,'院政の上皇'),target=await fixture(h,'織田信長'),other=await fixture(h,'武田信玄',{startCastle:'odawara'}),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'player-rules-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);holder.term=term;
 h.sql.prepare('INSERT INTO insei_accounts VALUES(?,?,?,?,?)').run(holder.user.id,JSON.stringify({...initialInseiAccount(),authority:100000}),1,crypto.randomUUID(),h.now);
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));return{holder,target,other};
}
function effects(snapshot,at=snapshot.clock.elapsedMs){const g=GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{courtEstateProjection:snapshot.courtEstateProjection});return g.getWorldRuleEffects(at);}
function ban(h,p,actor){h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(p.user.id,'fixture',actor.user.id,h.now,h.now);}
function rename(h,p,name){h.sql.prepare('UPDATE users SET name=?,name_key=? WHERE id=?').run(name,playerNameKey(name),p.user.id);}
let checks=0,calls=0,maxBindings=0;
async function scope(name,fn){const h=harness();h.now=Date.UTC(2026,10,29,5);const statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}

await scope('target search is holder-only, bounded, includes self and escapes normalized wildcard names',async h=>{
 const {holder,target,other}=await setup(h),cap=(await h.api('/health')).data;
 assert.equal(cap.features.inseiPlayerRules,true);assert.equal((await view(h,holder)).playerTargets,true);
 await h.api(ROOT+'?playerQuery=',{token:other.token,expected:403});
 const initial=(await h.api(ROOT+'?playerQuery=',{token:holder.token})).data.targets;
 assert(initial.players.some(p=>p.id===holder.user.id));assert(initial.players.every(p=>typeof p.id==='string'&&typeof p.name==='string'&&!Object.keys(p).some(key=>/token|save|isAdmin|isDeputy|resources/.test(key))));
 assert.equal((await h.api(ROOT+'?playerQuery='+encodeURIComponent('％'),{token:holder.token})).data.targets.players.length,0);
 assert.equal((await h.api(ROOT+'?playerQuery='+encodeURIComponent('＿'),{token:holder.token})).data.targets.players.length,0);
 ban(h,target,holder);assert(!(await h.api(ROOT+'?playerQuery=',{token:holder.token})).data.targets.players.some(p=>p.id===target.user.id));
 for(let i=0;i<32;i++)h.sql.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?,?)').run('u_search_'+i,'検索対象'+i,'検索対象'+i,'織田家','search-token-'+i,h.now,h.now);
 const many=(await h.api(ROOT+'?playerQuery='+encodeURIComponent('検索'),{token:holder.token})).data.targets;assert.equal(many.players.length,30);assert.equal(many.hasMore,true);
 await h.api(ROOT+'?playerQuery=&targetPlayerId='+other.user.id,{token:holder.token,expected:400});
 h.sql.exec('DROP TABLE insei_player_rule_state');await h.api('/health',{expected:503});
});

await scope('an explicit player instruction affects only that account and keeps global metadata intact',async h=>{
 const {holder,target,other}=await setup(h),before=save(h,target),r=(await adopt(h,holder,TEXT,target)).data;
 assert.equal(r.receipt.scope,'player');assert.equal(r.receipt.target.id,target.user.id);assert.equal(r.worldRules.scope,'player');assert.deepEqual(r.worldRules.current.overrideFields,['production.rice','researchCostPercent']);
 assert.deepEqual(save(h,target).state.resources,before.state.resources);assert.equal(count(h,'insei_player_rule_events'),1);
 h.now+=1000;
 assert.equal(effects(await get(h,target)).production.rice,100);assert.equal(effects(await get(h,target)).researchCostPercent,-100);
 for(const p of [holder,other])assert.equal(effects(await get(h,p)).production.rice,0);
 const global=await view(h,holder);assert.equal(global.current.id,'neutral');assert.equal(global.current.adoptedAt,0);assert.equal(global.current.effectiveElapsedMs,0);assert.equal(global.current.actorName,'');assert.equal(global.current.revision,global.revision);assert.equal(global.history.length,0);
 const scoped=await view(h,holder,target);assert.equal(scoped.current.revision,scoped.revision);assert.deepEqual(scoped.plans,[]);assert.deepEqual(scoped.proposals,[]);assert.equal(scoped.scopeLabel,'織田信長の全拠点');
 const snap=await get(h,target),g=GameEngine.fromSave(snap.save,GAME_OFFICERS,{courtEstateProjection:snap.courtEstateProjection});g.state.turn=Math.floor(snap.clock.elapsedMs/60000);g.state.realtime.elapsed=snap.clock.elapsedMs%60000/1000;assert.equal(g.researchCost('commerce').gold,0);assert.equal(g.courtEstateEffects().active,false);
});

await scope('unmentioned fields keep following global rules while explicit fields stay individually assigned',async h=>{
 const {holder,target,other}=await setup(h);await adopt(h,holder,'金銭生産を30%増やす。兵糧生産を20%増やす。');h.now+=1000;
 await adopt(h,holder,'兵糧生産を2倍にする。',target);h.now+=1000;
 await adopt(h,holder,'金銭生産を3倍にする。兵糧生産を50%増やす。研究費を半額にする。');h.now+=1000;
 const personal=effects(await get(h,target)),ordinary=effects(await get(h,other));assert.equal(personal.production.rice,100);assert.equal(ordinary.production.rice,50);assert.equal(personal.production.gold,200);assert.equal(personal.researchCostPercent,-50);assert.equal(ordinary.production.gold,200);
 const displayed=await view(h,holder,target);assert.equal(displayed.current.effects.production.gold,200);assert.deepEqual(displayed.current.overrideFields,['production.rice']);
});

await scope('same-value explicit assignments pin a field and explicit release returns it to global inheritance',async h=>{
 const {holder,target}=await setup(h),q=(await interpret(h,holder,'兵糧生産を通常に戻す。',target)).data.interpretation;
 assert(q.canApply);assert.deepEqual(q.changes,[]);assert.deepEqual(q.specifiedFields,['production.rice']);assert.deepEqual(q.overrideFields,['production.rice']);await h.api(ROOT+'/adopt',post(holder,adoptBody(h,holder,q)));h.now+=1000;
 const clear=(await interpret(h,holder,'個別指定を解除して全体に従う。',target)).data.interpretation;assert(clear.canApply);assert(clear.clearOverrides);assert.deepEqual(clear.changes,[]);assert.deepEqual(clear.overrideFields,[]);await h.api(ROOT+'/adopt',post(holder,adoptBody(h,holder,clear)));h.now+=1000;
 await adopt(h,holder,'兵糧生産を通常に戻す。',target);h.now+=1000;await adopt(h,holder,'兵糧生産を2倍にする。');h.now+=1000;assert.equal(effects(await get(h,target)).production.rice,0);
 await adopt(h,holder,'個別指定を解除して全体に従う。',target);h.now+=1000;assert.equal(effects(await get(h,target)).production.rice,100);assert.deepEqual((await view(h,holder,target)).current.overrideFields,[]);
 assert.equal((await interpret(h,holder,'個別指定を解除して全体に従う。',target)).data.interpretation.canApply,false);
});

await scope('a written name resolves to one ID and ambiguous, missing or mismatching targets never fall back globally',async h=>{
 const {holder,target,other}=await setup(h),source='「織田信長」の兵糧生産を30%増やす。',q=(await interpret(h,holder,source)).data.interpretation;
 assert.equal(q.target.id,target.user.id);assert.equal(q.text,source);assert(q.canApply);await h.api(ROOT+'/adopt',post(holder,adoptBody(h,holder,q)));h.now+=1000;assert.equal(effects(await get(h,target)).production.rice,30);assert.equal(effects(await get(h,other)).production.rice,0);
 let before=authority(h,holder);await interpret(h,holder,'「存在しない領主」の兵糧生産を2倍にする。',null,409);assert.equal(authority(h,holder),before);
 await interpret(h,holder,source,other,409);assert.equal(authority(h,holder),before);
 const mixed=(await interpret(h,holder,'「織田信長」の金銭生産を2倍にする。「武田信玄」の兵糧生産を3倍にする。')).data.interpretation;assert.equal(mixed.canApply,false);assert.equal(mixed.quoteToken,null);assert.equal(count(h,'insei_world_rule_events'),1);
 const unsupported=(await interpret(h,holder,'「織田信長」の兵糧生産を2倍にする。全員の研究費を無料にする。')).data.interpretation;assert.equal(unsupported.canApply,false);assert.equal(count(h,'insei_world_rule_events'),1);
});

await scope('target IDs bind paid request hashes and adoption tokens including automatic name resolution',async h=>{
 const {holder,target,other}=await setup(h),b=interpretBody(h,holder,TEXT,target),first=(await h.api(ROOT+'/interpret',post(holder,b))).data,q=first.interpretation;
 assert.equal((await h.api(ROOT+'/interpret',post(holder,{...b,targetPlayerId:other.user.id},409))).data.error.code,'REQUEST_ID_REUSED');
 const apply=adoptBody(h,holder,q);for(const id of [null,other.user.id])await h.api(ROOT+'/adopt',post(holder,{...apply,targetPlayerId:id},409));assert.equal(count(h,'insei_world_rule_events'),0);
 const before=authority(h,holder),replay=(await h.api(ROOT+'/interpret',post(holder,b))).data;assert.equal(replay.idempotent,true);assert.equal(authority(h,holder),before);
 await h.api(ROOT+'/adopt',post(holder,apply));assert.equal((await h.api(ROOT+'/adopt',post(holder,{...apply,targetPlayerId:other.user.id},409))).data.error.code,'REQUEST_ID_REUSED');
});

await scope('renames invalidate an unadopted review but a committed policy follows the same ID through name reuse',async h=>{
 const {holder,target,other}=await setup(h),request=interpretBody(h,holder,'「織田信長」の兵糧生産を2倍にする。'),q=(await h.api(ROOT+'/interpret',post(holder,request))).data.interpretation;
 rename(h,target,'織田信長改');const before=authority(h,holder);const retry=(await h.api(ROOT+'/interpret',post(holder,request))).data;assert.equal(retry.interpretation.target.id,target.user.id);assert.equal(authority(h,holder),before);
 assert.equal((await h.api(ROOT+'/adopt',post(holder,adoptBody(h,holder,q),409))).data.error.code,'INSEI_TARGET_CHANGED');
 await adopt(h,holder,TEXT,target);h.now+=1000;rename(h,target,'織田新名');rename(h,other,'織田信長');h.now+=1000;
 assert.equal(effects(await get(h,target)).production.rice,100);assert.equal(effects(await get(h,other)).production.rice,0);assert.equal((await view(h,holder,target)).target.name,'織田新名');
});

for(const phase of ['interpret','adopt'])for(const change of ['rename','ban','expulsion'])await scope('a concurrent target '+change+' prevents '+phase+' without partial writes',async h=>{
 const {holder,target,other}=await setup(h),b=interpretBody(h,holder,TEXT,target),q=phase==='adopt'?(await h.api(ROOT+'/interpret',post(holder,b))).data.interpretation:null,before=authority(h,holder),world=ledgers(h),source=save(h,target);
 h.beforeBatch=statements=>{if(!(phase==='interpret'?isInterpretation:isAdoption)(statements))return;h.beforeBatch=null;if(change==='rename')rename(h,target,'更新後の領主');if(change==='ban')ban(h,target,holder);if(change==='expulsion')h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord',?,'fixture',?,?)").run(target.user.id,JSON.stringify(source),other.user.id,h.now);};
 const r=await h.api(ROOT+'/'+phase,post(holder,phase==='interpret'?b:adoptBody(h,holder,q),409));assert(['INSEI_TARGET_CHANGED','INSEI_TARGET_UNAVAILABLE'].includes(r.data.error.code));assert.equal(authority(h,holder),before);assert.deepEqual(ledgers(h),world);
});

await scope('adoption retries recover exactly once and failed transactions leave neither target nor global changes',async h=>{
 const {holder,target}=await setup(h),q=(await interpret(h,holder,TEXT,target)).data.interpretation,b=adoptBody(h,holder,q),before=ledgers(h);
 h.beforeBatch=ss=>{if(!isAdoption(ss))return;h.beforeBatch=null;ss.push(h.db.prepare('UPDATE missing_player_rule_fixture SET n=1'));};await h.api(ROOT+'/adopt',post(holder,b,500));assert.deepEqual(ledgers(h),before);
 h.afterBatch=ss=>{if(!isAdoption(ss))return;h.afterBatch=null;throw Error('lost player rule response');};await h.api(ROOT+'/adopt',post(holder,b,500));assert.equal(count(h,'insei_player_rule_events'),1);
 rename(h,target,'新しい織田');const recovered=(await h.api(ROOT+'/adopt',post(holder,b))).data;assert(recovered.idempotent);assert.equal(recovered.receipt.target.name,'織田信長');assert.equal(recovered.worldRules.target.name,'新しい織田');assert.equal(count(h,'insei_player_rule_events'),1);
 const original=clone(recovered.receipt);h.now+=1000;await adopt(h,holder,'金銭生産を3倍にする。');assert.deepEqual((await h.api(ROOT+'/adopt',post(holder,{...b,deviceId:'receipt-reader',expectedRevision:0}))).data.receipt,original);
});

for(const change of ['ban','expulsion'])await scope('a committed receipt stays recoverable after target '+change+' including a lost response',async h=>{
 const {holder,target,other}=await setup(h),q=(await interpret(h,holder,TEXT,target)).data.interpretation,b=adoptBody(h,holder,q),source=save(h,target),before=authority(h,holder);
 h.afterBatch=statements=>{if(!isAdoption(statements))return;h.afterBatch=null;if(change==='ban')ban(h,target,holder);else h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord',?,'fixture',?,?)").run(target.user.id,JSON.stringify(source),other.user.id,h.now);throw Error('lost response after target moderation');};
 await h.api(ROOT+'/adopt',post(holder,b,500));assert.equal(count(h,'insei_world_rule_requests'),1);
 const replay=(await h.api(ROOT+'/adopt',post(holder,b))).data;assert.equal(replay.idempotent,true);assert.equal(replay.receipt.target.id,target.user.id);assert.equal(replay.worldRules.scope,'player');assert.equal(replay.worldRules.target.id,target.user.id);assert.equal(replay.worldRules.available,false);assert.equal(authority(h,holder),before);
 await interpret(h,holder,TEXT,target,409);assert.equal(authority(h,holder),before);assert.equal(count(h,'insei_player_rule_events'),1);
});

await scope('the two carry-in streams and future boundaries compose correctly after an offline anchor',async h=>{
 const {holder,target,other}=await setup(h);await adopt(h,holder,'金銭生産を30%増やす。兵糧生産を20%増やす。');h.now+=1000;const p=(await adopt(h,holder,'兵糧生産を2倍にする。',target)).data.receipt;h.now+=1000;
 const anchor=p.effectiveElapsedMs+1,saved=save(h,target);saved.state.worldClock={...(saved.state.worldClock||{}),elapsedMs:anchor};saved.state.turn=Math.floor(anchor/60000);saved.state.realtime.elapsed=anchor%60000/1000;
 const g=(await adopt(h,holder,'金銭生産を3倍にする。研究費を半額にする。')).data.receipt;h.now+=1000;await adopt(h,holder,'木材生産を2倍にする。',other);h.now+=1000;
 const clock=(await get(h,target)).clock,ctx=await attachWorldRulesContext(h.db,target.user,saved,clock,{projection:null,guard:{sql:'1=1',args:[]}},{hash:async()=> 'scoped-offline-proof'}),points=ctx.projection.worldRules.points;
 assert.equal(points[0].effectiveElapsedMs,p.effectiveElapsedMs);assert.equal(points[0].effects.production.gold,30);assert.equal(points[0].effects.production.rice,100);
 const changed=points.find(point=>point.revision===g.revision);assert(changed);assert.equal(changed.effects.production.gold,200);assert.equal(changed.effects.production.rice,100);assert.equal(changed.effects.researchCostPercent,-50);assert.equal(points.length,2);
 saved.state.worldClock.id=clock.id;const engine=GameEngine.fromSave(saved,GAME_OFFICERS,{courtEstateProjection:ctx.projection});assert.equal(engine.getWorldRuleEffects(clock.elapsedMs).production.rice,100);
});

await scope('unrelated target histories consume no replay page and long relevant histories remain bounded',async h=>{
 const {holder,target,other}=await setup(h),a=(await adopt(h,holder,TEXT,target)).data.receipt;h.now+=1000;const b=(await adopt(h,holder,'木材生産を2倍にする。',other)).data.receipt;
 const base=Math.max(a.effectiveElapsedMs,b.effectiveElapsedMs),insert=h.sql.prepare('INSERT INTO insei_world_rule_events VALUES(?,?,?,?,?)'),link=h.sql.prepare('INSERT INTO insei_player_rule_events VALUES(?,?)');
 for(let revision=3;revision<=1082;revision++){const own=revision>552,receipt=own?a:b;insert.run(revision,receipt.planId,base+revision,JSON.stringify({...receipt,revision}),h.now);link.run(revision,(own?target:other).user.id);}
 h.sql.prepare('UPDATE insei_world_rule_state SET revision=1082,effective_elapsed_ms=? WHERE id=1').run(base+1082);
 const snapshot=save(h,target),clock={elapsedMs:base+1200},context={projection:null,guard:{sql:'1=1',args:[]}},helpers={hash:async()=> 'long-player-proof'};
 const first=await attachWorldRulesContext(h.db,target.user,snapshot,clock,context,helpers);assert(first.projection.hasMore);assert.equal(first.projection.worldRules.points.length,513);assert(first.projection.worldRules.points.every(p=>p.planId==='neutral'||p.planId===a.planId));
 snapshot.state.worldClock={...(snapshot.state.worldClock||{}),elapsedMs:first.projection.asOfElapsedMs};const next=await attachWorldRulesContext(h.db,target.user,snapshot,clock,context,helpers);assert(!next.projection.hasMore);assert(next.projection.worldRules.points.length<30);assert.equal(next.projection.asOfElapsedMs,clock.elapsedMs);
});

await scope('stale scopes, raw prose and forged user saves cannot override target authority',async h=>{
 const {holder,target,other}=await setup(h),source='「織田信長」の兵糧生産を2倍にする。',q=(await interpret(h,holder,source)).data.interpretation,b=adoptBody(h,holder,q);
 await adopt(h,holder,'研究費を半額にする。',other);await h.api(ROOT+'/adopt',post(holder,b,409));assert.equal(targetState(h,target),undefined);
 await adopt(h,holder,source);h.now+=1000;
 const scoped=await view(h,holder,target);assert(!JSON.stringify(scoped).includes(source));assert(!JSON.stringify(scoped).includes('interpretationRequestId'));
 const outsider=await view(h,other);assert.equal(outsider.available,false);const snapshot=await get(h,other),forged=clone(snapshot.save);forged.state.worldRules={targetPlayerId:other.user.id,production:{gold:10000}};
 const synced=(await h.api('/sync',{method:'PUT',token:other.token,body:{deviceId:other.deviceId,revision:snapshot.revision,save:forged,worldRulesVersion:2}})).data;assert.equal(synced.save.state.worldRules,undefined);assert.equal(effects(synced).production.rice,0);
});

console.log(JSON.stringify({ok:true,checks,calls,maxBindings}));
