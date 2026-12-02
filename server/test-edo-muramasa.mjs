import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const route='/edo/muramasa';
const body=(h,actor,target)=>({
  requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision,targetPlayerId:target.user.id
});
const cast=(h,actor,request)=>h.api(route,post(actor,request,null));
const read=(h,player)=>h.api('/sync?deviceId='+player.deviceId,{token:player.token});
const write=(h,player,revision,value)=>h.api('/sync',{method:'PUT',token:player.token,body:{deviceId:player.deviceId,revision,save:value},expected:null});
const receipts=(h,actor)=>h.sql.prepare("SELECT COUNT(*) AS n FROM reward_requests WHERE actor_id=? AND kind='edo_muramasa'").get(actor.user.id).n;
const branchLedger=(h,player)=>h.sql.prepare('SELECT * FROM branch_states WHERE actor_id=? AND campaign_id=?').get(player.user.id,save(h,player).state.walking.campaignId);
const troops=state=>state.troops+Object.values(state.castles).filter(c=>c.owner===state.clan).reduce((sum,c)=>sum+c.troops,0)+state.branches.reduce((sum,b)=>sum+(b.stationedTroops||0),0);

async function actors(h){
  const owner=await fixture(h,'江戸の領主',{admin:true});
  const target=await fixture(h,'尾張の領主',{startCastle:'kiyosu',holdings:['osaka']});
  return {owner,target};
}
async function train(h,actor){
  const {data}=await read(h,actor);
  const game=GameEngine.fromSave(data.save,GAME_OFFICERS,{isAdmin:true});
  assert(game.createHero({name:'葵丸'}).ok);
  assert(game.trainHero().ok);
  assert(game.equipHeroEquipment('weapon_01').ok);
  const result=await write(h,actor,data.revision,game.exportSnapshot());
  assert.equal(result.response.status,200,result.data.error?.message);
  assert.equal(result.data.save.state.hero.equipment.weapon,'weapon_01');
  return result.data.save.state.hero;
}
function station(h,target){
  const branches=[{id:'osaka_north',parentCastleId:'osaka',direction:'north',level:2,fallen:false,stationedTroops:18}];
  updateSave(h,target,s=>{
    s.troops=1;s.castles[s.home].troops=2;s.castles.osaka.troops=1;s.branches=branches;
  });
  const s=save(h,target).state;
  h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,resolved_elapsed_ms,updated_at) VALUES(?,?,1,?,?,?)').run(target.user.id,s.walking.campaignId,JSON.stringify({branches,jobs:[]}),s.worldClock.elapsedMs,h.now);
  assert.equal(troops(s),22);
}
function unchanged(h,owner,target){
  return {owner:row(h,owner),target:row(h,target),branches:branchLedger(h,target),receipts:receipts(h,owner)};
}
async function success(h,owner,request){
  const result=await cast(h,owner,request);
  assert.equal(result.response.status,200,result.data.error?.message);
  const receipt=result.data.muramasa;
  assert.equal(receipt.requestId,request.requestId);
  assert.equal(receipt.targetPlayerId,request.targetPlayerId);
  assert.equal(receipt.removedTroops,Math.floor(receipt.troopsBefore/4));
  assert.equal(receipt.troopsAfter,receipt.troopsBefore-receipt.removedTroops);
  assert.equal(receipt.hpAfter,Math.floor(receipt.hpBefore/2));
  return result.data;
}
async function rejection(h,owner,target,actor,request){
  const before=unchanged(h,owner,target),result=await cast(h,actor,request);
  assert(result.response.status>=400&&result.response.status<500,JSON.stringify(result.data));
  assert.deepEqual(unchanged(h,owner,target),before);
}
async function scenario(name,run){
  const h=harness();
  try{await run(h);console.log('PASS '+name);}
  finally{h.close();}
}

await scenario('Edo lord spends current hero HP and removes exactly one quarter of the selected army',async h=>{
  const {owner,target}=await actors(h);
  const hero=await train(h,owner);
  // Saves created before hero HP existed start at their equipped vitality.
  updateSave(h,owner,s=>{delete s.hero.hp;});
  const fullHealth=globalThis.SengokuHero.stats(hero,'tokugawa').vitality;
  station(h,target);
  const {data:list}=await h.api(route+'?q='+encodeURIComponent('尾張'),{token:owner.token});
  assert(list.targets.some(t=>t.id===target.user.id&&t.name==='尾張の領主'));
  assert(!list.targets.some(t=>t.id===owner.user.id));
  const initial=save(h,target),oldOwner=save(h,owner),request=body(h,owner,target);
  const first=await success(h,owner,request);
  assert.equal(first.muramasa.idempotent,false);
  assert.equal(first.muramasa.troopsBefore,22);
  assert.equal(first.muramasa.troopsAfter,17);
  assert.equal(first.muramasa.hpBefore,fullHealth);
  assert.equal(first.save.state.hero.hp,first.muramasa.hpAfter);
  assert.equal(troops(save(h,target).state),17);
  assert.deepEqual(save(h,target).state.castles.odawara,initial.state.castles.odawara);
  assert.deepEqual(JSON.parse(branchLedger(h,target).state_json).branches,save(h,target).state.branches);
  const committed=unchanged(h,owner,target);
  const retried=await success(h,owner,request);
  assert.equal(retried.muramasa.idempotent,true);
  assert.deepEqual(unchanged(h,owner,target),committed);
  const other=await fixture(h,'遠江の領主',{startCastle:'inuyama'}),otherBefore=row(h,other);
  await rejection(h,owner,target,owner,{...request,targetPlayerId:other.user.id});
  assert.deepEqual(row(h,other),otherBefore);
  const second=await success(h,owner,body(h,owner,target));
  assert.equal(second.muramasa.idempotent,false);
  assert.equal(second.muramasa.troopsBefore,17);
  assert.equal(second.muramasa.troopsAfter,13);
  assert.equal(second.muramasa.hpBefore,first.muramasa.hpAfter);
  assert.equal(receipts(h,owner),2);
  assert.equal((await read(h,owner)).data.save.state.hero.hp,second.muramasa.hpAfter);
  assert.equal(troops((await read(h,target)).data.save.state),13);

  // Cached save content may arrive under a new transport revision after reconnect.
  const rewoundHero=await write(h,owner,row(h,owner).revision,oldOwner);
  assert.equal(rewoundHero.response.status,200);
  assert.equal(save(h,owner).state.hero.hp,second.muramasa.hpAfter);
  const rewoundTroops=await write(h,target,row(h,target).revision,initial);
  assert.equal(rewoundTroops.response.status,409);
  assert.equal(rewoundTroops.data.error.code,'TROOP_STATE_CHANGED');
  assert.equal(troops(save(h,target).state),13);
  assert.deepEqual(JSON.parse(branchLedger(h,target).state_json).branches,save(h,target).state.branches);
});

await scenario('each new cast halves 1052 of 6697 HP and an older receipt preserves the latest health',async h=>{
  const {owner,target}=await actors(h),model=globalThis.SengokuHero;
  await train(h,owner);
  updateSave(h,owner,s=>{
    const hero=s.hero;
    hero.xp=model.MAX_XP;hero.bond=100;hero.equipment.weapon='muramasa';hero.inventory.muramasa=model.MAX_UPGRADE;
    for(const slot of model.slots.slice(1)){
      hero.equipment[slot]=slot+'_08';hero.inventory[hero.equipment[slot]]=model.MAX_UPGRADE;
    }
    hero.hp=1052;
  });
  assert.deepEqual(model.health(save(h,owner).state.hero,'tokugawa'),{current:1052,max:6697});
  const requests=[];
  let before=1052;
  for(const after of [526,263,131]){
    const request=body(h,owner,target),result=await success(h,owner,request);
    requests.push(request);
    assert.equal(result.muramasa.idempotent,false);
    assert.equal(result.muramasa.hpBefore,before);
    assert.equal(result.muramasa.hpAfter,after);
    assert.deepEqual(model.health(result.save.state.hero,'tokugawa'),{current:after,max:6697});
    const loaded=await read(h,owner);
    assert.equal(loaded.response.status,200);
    assert.deepEqual(model.health(loaded.data.save.state.hero,'tokugawa'),{current:after,max:6697});
    before=after;
  }
  assert.equal(new Set(requests.map(request=>request.requestId)).size,3);
  assert.equal(receipts(h,owner),3);
  const committed=unchanged(h,owner,target),replayed=await success(h,owner,requests[0]);
  assert.equal(replayed.muramasa.idempotent,true);
  assert.equal(replayed.muramasa.hpAfter,526);
  assert.equal(replayed.save.state.hero.hp,131,'An old receipt returns the latest saved HP without another charge');
  assert.deepEqual(unchanged(h,owner,target),committed);
});

await scenario('denied and impossible curses have no effect on either save',async h=>{
  const {owner,target}=await actors(h);
  await rejection(h,owner,target,owner,body(h,owner,target));
  await train(h,owner);
  await rejection(h,owner,target,target,body(h,target,owner));
  await rejection(h,owner,target,owner,body(h,owner,owner));
  for(const patch of [{deviceId:'other-device'},{expectedRevision:0},{targetPlayerId:crypto.randomUUID()}]){
    await rejection(h,owner,target,owner,{...body(h,owner,target),...patch});
  }
  updateSave(h,target,s=>{
    s.troops=3;
    for(const castle of Object.values(s.castles))if(castle.owner===s.clan)castle.troops=0;
  });
  await rejection(h,owner,target,owner,body(h,owner,target));
  updateSave(h,target,s=>{s.troops=10;});
  updateSave(h,owner,s=>{s.hero.hp=1;});
  const last=await success(h,owner,body(h,owner,target));
  assert.equal(last.muramasa.hpAfter,0);
  assert.equal(troops(save(h,target).state),8);
  await rejection(h,owner,target,owner,body(h,owner,target));
});

await scenario('training raises spendable HP and syncing cannot refund a curse or award a level twice',async h=>{
  const {owner,target}=await actors(h);
  await train(h,owner); // One training session leaves the character below level 2.
  const first=await success(h,owner,body(h,owner,target));
  const trained=GameEngine.fromSave(first.save,GAME_OFFICERS,{isAdmin:true});
  const levelUp=trained.trainHero();
  assert(levelUp.ok&&levelUp.levelUp);
  const grownHp=first.muramasa.hpAfter+35;
  assert.equal(trained.getHeroStatus().health.current,grownHp);
  const oldClient=trained.exportSnapshot();
  oldClient.state.hero.hp=first.muramasa.hpAfter;
  const growth=await write(h,owner,first.revision,oldClient);
  assert.equal(growth.response.status,200,growth.data.error?.message);
  assert.equal(growth.data.save.state.hero.hp,grownHp);
  const resubmitted=await write(h,owner,growth.data.revision,oldClient);
  assert.equal(resubmitted.response.status,200,resubmitted.data.error?.message);
  assert.equal(resubmitted.data.save.state.hero.hp,grownHp);
  const oldTab=GameEngine.fromSave(oldClient,GAME_OFFICERS,{isAdmin:true});
  const sameLevel=oldTab.trainHero();
  assert(sameLevel.ok&&!sameLevel.levelUp);
  const oldTabSave=oldTab.exportSnapshot();
  assert.equal(oldTabSave.state.hero.hp,first.muramasa.hpAfter);
  const continued=await write(h,owner,resubmitted.data.revision,oldTabSave);
  assert.equal(continued.response.status,200,continued.data.error?.message);
  assert.equal(continued.data.save.state.hero.hp,grownHp);

  const request=body(h,owner,target),castAfterLevel=await success(h,owner,request);
  assert.equal(castAfterLevel.muramasa.hpBefore,grownHp);
  assert.equal(castAfterLevel.save.state.hero.hp,Math.floor(grownHp/2));
  const cached=await write(h,owner,castAfterLevel.revision,continued.data.save);
  assert.equal(cached.response.status,200,cached.data.error?.message);
  assert.equal(cached.data.save.state.hero.hp,castAfterLevel.muramasa.hpAfter);
  const replay=await success(h,owner,request);
  assert(replay.muramasa.idempotent);
  assert.equal(replay.save.state.hero.hp,castAfterLevel.muramasa.hpAfter);

  const next=GameEngine.fromSave(replay.save,GAME_OFFICERS,{isAdmin:true});
  assert(next.trainHero().levelUp);
  const updated=await write(h,owner,replay.revision,next.exportSnapshot());
  assert.equal(updated.response.status,200,updated.data.error?.message);
  const latest=await read(h,owner);
  assert.equal(latest.data.save.state.hero.hp,castAfterLevel.muramasa.hpAfter+35);
});

await scenario('overlapping attempts commit a single pair of changes for the reviewed actor revision',async h=>{
  const {owner,target}=await actors(h);
  await train(h,owner);
  const request=body(h,owner,target),initial=troops(save(h,target).state);
  let entered=0,resume;
  const barrier=new Promise(resolve=>{resume=resolve;});
  h.beforeBatch=async statements=>{
    if(!statements.some(s=>/INSERT (?:OR IGNORE )?INTO reward_requests/i.test(s.sql)))return;
    if(++entered===2){h.beforeBatch=null;resume();}
    await barrier;
  };
  const results=await Promise.all([cast(h,owner,request),cast(h,owner,{...request,requestId:crypto.randomUUID()})]);
  assert.deepEqual(results.map(r=>r.response.status).sort(),[200,409]);
  assert.equal(troops(save(h,target).state),initial-Math.floor(initial/4));
  assert.equal(receipts(h,owner),1);
});

await scenario('a target edit concurrent with the cast cannot partially debit HP or revive lost soldiers',async h=>{
  const {owner,target}=await actors(h);
  await train(h,owner);
  const before=row(h,owner),request=body(h,owner,target);
  let edited;
  h.beforeBatch=statements=>{
    if(!statements.some(s=>/INSERT (?:OR IGNORE )?INTO reward_requests/i.test(s.sql)))return;
    h.beforeBatch=null;
    updateSave(h,target,s=>{s.troops+=100;});
    edited=row(h,target);
  };
  const result=await cast(h,owner,request);
  assert.equal(result.response.status,409,result.data.error?.message);
  assert(edited);
  assert.deepEqual(row(h,owner),before);
  assert.deepEqual(row(h,target),edited);
  assert.equal(receipts(h,owner),0);
});

await scenario('the guarded transaction executes under the D1 expression and parameter limits',async h=>{
  const {owner,target}=await actors(h);
  await train(h,owner);
  station(h,target);
  const directory=mkdtempSync(join(tmpdir(),'sengoku-muramasa-'));
  const database=join(directory,'before.sqlite'),queries=new Map();
  let transaction;
  try{
    const capture=(sql,params)=>queries.set(sql,{sql,params});
    h.beforeStatement=capture;
    h.beforeBatch=statements=>{
      for(const {sql,params} of statements)capture(sql,params);
      if(statements.some(s=>/INSERT INTO reward_requests/i.test(s.sql))){
        h.sql.prepare('VACUUM INTO ?').run(database);
        transaction=statements.map(({sql,params})=>({sql,params}));
      }
    };
    await success(h,owner,body(h,owner,target));
    assert(transaction);
    const replay=spawnSync('python3',['-c',`
import json, sqlite3, sys
payload = json.load(sys.stdin)
db = sqlite3.connect(payload['database'], cached_statements=0)
db.execute('PRAGMA foreign_keys=ON')
limits = {'SQL_LENGTH':100000, 'VARIABLE_NUMBER':100, 'COMPOUND_SELECT':5,
          'FUNCTION_ARG':32, 'COLUMN':100, 'LENGTH':2000000,
          'LIKE_PATTERN_LENGTH':50, 'EXPR_DEPTH':100, 'TRIGGER_DEPTH':10}
for key, value in limits.items():
    db.setlimit(getattr(sqlite3, 'SQLITE_LIMIT_'+key), value)
for row in payload['queries']:
    db.execute('EXPLAIN '+row['sql'], row['params']).fetchall()
with db:
    for row in payload['transaction']:
        db.execute(row['sql'], row['params']).fetchall()
for user_id, expected in payload['saves']:
    actual, = db.execute('SELECT save_json FROM player_saves WHERE user_id=?', [user_id]).fetchone()
    assert json.loads(actual) == expected
assert not db.execute('PRAGMA foreign_key_check').fetchall()
`],{input:JSON.stringify({database,queries:[...queries.values()],transaction,
        saves:[[owner.user.id,save(h,owner)],[target.user.id,save(h,target)]]}),encoding:'utf8'});
    assert.equal(replay.status,0,replay.error?.message||replay.stderr);
    const maxBindings=Math.max(...[...queries.values()].map(q=>q.params.length));
    console.log(`D1 verified ${queries.size} query shapes, ${transaction.length} transactional writes and ${maxBindings} maximum bound parameters`);
  }finally{rmSync(directory,{recursive:true,force:true});}
});
