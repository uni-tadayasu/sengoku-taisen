'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const roster={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),roster);
const officers=JSON.parse(JSON.stringify(roster.window.SENGOKU_OFFICERS));
const game=()=>{const g=new E({officers,seed:1});g._cpuTurn=()=>[];g.state.resources.rice=1000000;for(const c of g.adjacentTargets()){g.state.castles[c.id].troops=100;g.state.castles[c.id].wall=1;}return g;};
const stable=g=>{const s=JSON.parse(g.exportSave());delete s.savedAt;return JSON.stringify(s);};
const load=g=>{const h=E.fromSave(g.exportSave(),officers);h._cpuTurn=()=>[];return h;};
const advance=(g,seconds)=>{const rows=[];for(let left=seconds;left>1e-9;){const n=Math.min(5,left);rows.push(...g.tick(n).marchResults||[]);left-=n;}return rows;};
const targets=g=>g.adjacentTargets().map(c=>({id:c.id,duration:g.previewBattle(c.id,'balanced',500).travel.durationMs})).sort((a,b)=>a.duration-b.duration);
const launch=(g,index,targetId,troops=500)=>{assert(g.assignArmy([g.state.officers[index]]).ok);const r=g.departAttack(targetId,'balanced',troops);assert(r.accepted,r.message);return r.march;};
const launchThree=g=>{const rows=targets(g);return[launch(g,0,rows.at(-1).id),launch(g,1,rows[0].id),launch(g,2,rows[1].id)];};
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}

test('three independent marches reserve troops and costs; a fourth cannot mutate anything',()=>{
  const g=game(),before=structuredClone(g.state),rows=launchThree(g);
  assert.equal(E.maxConcurrentMarches,3);assert.equal(D.maxConcurrentMarches,3);
  assert.equal(E.activeMarches(g.state).length,3);assert.equal(g.state.march.id,rows[0].id);assert.equal(g.state.marchQueue.length,2);
  assert.equal(g.getMarchStatuses().length,3);assert.equal(g.reservedTroops(),1500);
  assert.equal(g.state.troops,before.troops-1500);assert.equal(g.state.resources.rice,before.resources.rice-rows.reduce((n,m)=>n+m.foodCost,0));assert.equal(g.state.command,before.command-3);
  const saved=stable(g),blocked=g.departAttack(targets(game())[2].id,'balanced',300);assert.equal(blocked.code,'MARCH_ACTIVE');assert.match(blocked.message,/3件/);assert.equal(stable(g),saved);
  const retry=g.departAttack(rows[1].targetCastleId,'balanced',500);assert(retry.idempotent);assert.equal(retry.march.id,rows[1].id);assert.equal(stable(g),saved);
  assert.equal(g.state.stats.battles,0);assert.equal(g.state.marchHistory.length,0);
});

test('a later departure can arrive first and frees only its own slot and escrow',()=>{
  const g=game(),rows=launchThree(g),first=rows[1];assert(first.arrivesElapsedMs<rows[0].arrivesElapsedMs);
  advance(g,first.arrivesElapsedMs/1000-.001);assert.equal(g.getMarchStatuses().length,3);
  const r=g.tick(.001);assert.equal(r.marchResults.length,1);assert.equal(r.marchResults[0].id,first.id);assert.equal(r.marchResults[0].resolvedElapsedMs,first.arrivesElapsedMs);
  assert.deepEqual(g.getMarchStatuses().map(m=>m.id),[rows[0].id,rows[2].id]);assert.equal(g.reservedTroops(),1000);
  assert.equal(g.state.stats.battles,1);assert.equal(g.state.marchHistory.length,1);
  assert.equal(g._marchBusy(),null);assert.equal(g.getMarchStatus().id,rows[0].id);
  const remaining=Math.max(...rows.map(m=>m.arrivesElapsedMs))-first.arrivesElapsedMs;advance(g,remaining/1000);
  assert.equal(g.state.march,null);assert.deepEqual(g.state.marchQueue,[]);assert.equal(g.state.marchHistory.length,3);assert.equal(g.state.stats.battles,3);assert.equal(g.reservedTroops(),0);
  const before=stable(g);assert.deepEqual(g.resolveDueMarches(),[]);assert.equal(stable(g),before);
});

test('all marching troops retain transport capacity; partial cancellation refunds only one army',()=>{
  const g=game(),rows=launchThree(g),before=structuredClone(g.state);
  assert.equal(g.troopTransportCapacity(),D.assetCap-1500);assert.equal(g.availableTroopCapacity(),Math.max(0,g.troopCapacity()-1500));
  const receipt=g._cancelMarch('この部隊を帰還させました。',rows[1].id);assert.equal(receipt.id,rows[1].id);
  assert.equal(g.state.troops,before.troops+500);assert.equal(g.state.resources.rice,before.resources.rice+rows[1].foodCost);assert.equal(g.state.command,before.command+1);
  assert.deepEqual(g.getMarchStatuses().map(m=>m.id),[rows[0].id,rows[2].id]);assert.equal(g.troopTransportCapacity(),D.assetCap-1000);
  const saved=stable(g);assert.equal(g._cancelMarch('再送',rows[1].id),null);assert.equal(stable(g),saved);
  const newTarget=targets(game()).find(t=>!rows.some(m=>m.targetCastleId===t.id));assert(launch(g,3,newTarget.id,300));assert.equal(g.getMarchStatuses().length,3);
});

test('three marching armies and timing survive save/load; old single-army saves still load',()=>{
  const g=game();launchThree(g);advance(g,4.5);const h=load(g);assert.deepEqual(h.state,g.state);assert.deepEqual(h.getMarchStatuses(),g.getMarchStatuses());
  const elapsed=Math.max(...g.getMarchStatuses().map(m=>m.remainingMs))/1000;advance(g,elapsed);advance(h,elapsed);assert.deepEqual(h.state,g.state);
  const legacy=game(),m=launch(legacy,0,targets(legacy)[0].id),save=JSON.parse(legacy.exportSave());delete save.state.marchQueue;
  const migrated=E.fromSave(save,officers);assert.equal(migrated.state.march.id,m.id);assert.deepEqual(migrated.state.marchQueue,[]);
});

test('malformed or excessive queues are rejected instead of losing a reserved army',()=>{
  const g=game();launchThree(g);for(const mutate of [s=>s.marchQueue.push(structuredClone(s.march)),s=>s.marchQueue[0]=structuredClone(s.march),s=>s.marchQueue[0]=null,s=>s.marchQueue[0].arrivesElapsedMs--,s=>s.marchQueue={},s=>s.marchQueue[0].troops=-1]){const save=JSON.parse(g.exportSave());mutate(save.state);assert.throws(()=>E.fromSave(save,officers));}
  assert.throws(()=>E.setActiveMarches(g.state,[...E.activeMarches(g.state),g.state.march]));
});

test('all participants stop recovering and cannot be deployed twice; formation can be edited slot by slot',()=>{
  const g=game(),ids=[...g.state.officers],rows=targets(g);for(const id of ids)g.state.officerHealth.values[id]=40;
  const first=g.departAttack(rows[0].id,'balanced',500);assert(first.accepted);const before=stable(g);
  assert.equal(g.departAttack(rows[1].id,'balanced',500).code,'OFFICER_MARCHING');assert.equal(stable(g),before);
  assert(g.assignArmy([ids[3],ids[1],ids[2]]).ok);assert(g.assignArmy([ids[3],ids[2]]).ok);assert(g.assignArmy([ids[3]]).ok);
  assert.equal(g.assignArmy([ids[0]]).code,'OFFICER_MARCHING');assert.equal(g.assignGovernor('farm',ids[0]).code,'OFFICER_MARCHING');
  const projected=E.projectOfficerHealth(g.state,10000);for(const id of ids.slice(0,3))assert.equal(projected.values[id],40);assert(projected.values[ids[3]]>40);
  const second=g.departAttack(rows[1].id,'balanced',500);assert(second.accepted,second.message);assert.equal(E.marchingOfficerIds(g.state).length,4);
  const all=E.projectOfficerHealth(g.state,10000);for(const id of ids)assert.equal(all.values[id],40);
});

test('server markers remain authoritative for every slot and exclude allied-rally troops from own reserves',()=>{
  const g=game(),rows=launchThree(g);E.setActiveMarches(g.state,rows.map((m,i)=>({...m,authority:'server',kind:i===2?'rally':i===1?'field':'castle',army:[...m.profile.army]})));
  const h=load(g),before=h.state.troops;advance(h,120);assert.equal(h.getMarchStatuses().length,3);assert.equal(h.state.marchHistory.length,0);assert.equal(h.state.troops,before);assert.equal(h.reservedTroops(),1000);
  h._settleCycle(1);assert.equal(h.getMarchStatuses().length,3);assert.equal(h.state.troops,before);
});

test('a cycle transition cancels and refunds every local march once',()=>{
  const g=game();g.state.turn=671;g.state.realtime.elapsed=59;const troops=g.state.troops;launchThree(g);const r=g.tick(1);
  assert.equal(g.state.cycle.index,1);assert.equal(g.state.march,null);assert.deepEqual(g.state.marchQueue,[]);assert.equal(g.state.troops,troops);
  assert.equal(r.marchResults.length,3);assert(g.state.marchHistory.every(m=>m.status==='cancelled'));assert.deepEqual(load(g).state,g.state);
});

test('clock relinking moves all local departure and arrival timestamps together',()=>{
  const g=game(),rows=launchThree(g),shift=150000;assert(g.applyWorldClock({id:'shared-clock',elapsedMs:shift,running:true,speed:1}).ok);
  for(const [i,m] of E.activeMarches(g.state).entries()){assert.equal(m.departedElapsedMs,rows[i].departedElapsedMs+shift);assert.equal(m.arrivesElapsedMs,rows[i].arrivesElapsedMs+shift);}
  assert.deepEqual(load(g).getMarchStatuses(),g.getMarchStatuses());
});

test('roaming armies settle in arrival order with distinct sequences and replay their original requests',()=>{
  const g=game(),castles=['edo','kiyosu','inuyama'],options=[],rows=[];
  for(let i=0;i<3;i++){const unit=E.roamingDeploymentUnits(E.roamingDeploymentDefaults(),castles[i])[0],o={requestId:'parallel-roaming-'+i,campaignId:g.state.walking.campaignId,sequence:0,deploymentUnit:unit};options.push(o);assert(g.assignArmy([g.state.officers[i]]).ok);const r=g.departRoamingBattle(unit.encounterId,'balanced',500,o);assert(r.accepted,r.message);rows.push(r.march);}
  assert.equal(g.state.roaming.sequence,0);advance(g,rows[1].arrivesElapsedMs/1000);assert.equal(g.state.roaming.sequence,1);
  const one=stable(g);assert(g.departRoamingBattle(options[1].deploymentUnit.encounterId,'balanced',500,options[1]).idempotent);assert.equal(stable(g),one);
  advance(g,(Math.max(...rows.map(m=>m.arrivesElapsedMs))-rows[1].arrivesElapsedMs)/1000);assert.equal(g.state.roaming.sequence,3);assert.deepEqual(g.state.roaming.history.map(b=>b.sequence),[2,1,0]);assert.equal(g.state.marchHistory.length,3);assert(g.state.marchHistory.every(m=>m.status==='resolved'));
  const h=load(g);for(const o of options){const before=stable(h),r=h.departRoamingBattle(o.deploymentUnit.encounterId,'balanced',500,o);assert(r.idempotent,r.message);assert.equal(r.battle.departureSequence??r.battle.sequence,o.sequence);assert.equal(stable(h),before);}
});

test('AI can use a free march slot after re-forming, respects pending sortie limits and avoids duplicate targets',()=>{
  const g=game();g.state.troops=100000;g.state.command=3;const policy=g.compileStrategy('弱い城から3回攻める').policy;
  assert(g.assignArmy([g.state.officers[0]]).ok);const first=g.planStrategy(policy);assert.equal(first.action,'attack');const launch1=g.executeStrategy(policy,first);assert(launch1.accepted);
  assert.equal(g.planStrategy(policy).code,'STRATEGY_OFFICERS');assert(g.assignArmy([g.state.officers[1]]).ok);
  const second=g.planStrategy(policy);assert.equal(second.action,'attack');assert.notEqual(second.castleId,first.castleId);assert.equal(second.progress.pending,1);assert.equal(second.progress.remaining,2);
  const onePolicy={...policy,maxBattles:1};assert.equal(g.planStrategy(onePolicy).code,'STRATEGY_MARCHING');
  const launch2=g.executeStrategy(policy,second);assert(launch2.accepted,launch2.message);assert.equal(g.getMarchStatuses().length,2);
  assert.equal(g.getMarchStatus(launch1.march.id).id,launch1.march.id);assert.notEqual(launch2.march.id,launch1.march.id);assert.deepEqual(launch2.march.profile.army,[g.state.officers[1]]);
});

console.log(`Concurrent march engine: ${passed} scenarios passed.`);
