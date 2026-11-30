'use strict';
// Finite personal escrows are returned once; no production data is accessed.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),scope={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),scope);
const officers=JSON.parse(JSON.stringify(scope.window.SENGOKU_OFFICERS)),copy=value=>structuredClone(value),tests=[];
const test=(name,run)=>tests.push([name,run]);
const branch=(parent,troops,extra={})=>({id:parent+'_north',parentCastleId:parent,direction:'north',level:2,fallen:false,stationedTroops:troops,...extra});
function make(options={}){const g=new E({officers,seed:77,startCastle:'kiyosu',...options});g.state.resources={gold:900000,rice:900000,wood:900000,stone:900000};return g;}
function fixture(options={}){
 const g=make(options);for(const castle of g.ownedCastles())g.state.castles[castle.id].troops=0;
 g.state.troops=4000;g.state.castles[g.state.home].troops=800;
 for(const [id,troops] of [['nijo',1200],['osaka',2300]])Object.assign(g.state.castles[id],{owner:g.state.clan,troops});
 g.state.branches=[branch('nijo',400),branch('osaka',500)];return g;
}
const ordinary=g=>g.state.troops+g.ownedCastles().filter(c=>c.id!=='kyoto_gosho').reduce((n,c)=>n+c.troops,0)+g.state.branches.reduce((n,b)=>n+(b.stationedTroops||0),0)+g.reservedTroops();
const special=g=>Object.values(g.state.covert.reserves).reduce((n,v)=>n+v,0)+g.state.covert.stations.reduce((n,v)=>n+v.count,0)+g.state.covert.dispatches.reduce((n,v)=>n+v.count,0);
const request=g=>({requestId:'map-recall-covert-'+g.state.covert.sequence,campaignId:g.state.walking.campaignId,sequence:g.state.covert.sequence});
const reject=(g,options,code)=>{const before=copy(g.state),result=g.recallAllMapTroops(options);assert.equal(result.ok,false);assert.equal(result.code,code);assert.deepEqual(g.state,before);return result;};
function launch(g,count=3){
 const targets=g.adjacentTargets().filter(c=>g.previewBattle(c.id,'balanced',500).ok);assert(targets.length>=count);
 const out=[];for(let i=0;i<count;i++){g.state.command=g.commandMax();assert(g.assignArmy([g.state.officers[i]]).ok);const r=g.departAttack(targets[i].id,'balanced',500);assert(r.accepted,r.message);out.push(r.march);}
 g.state.command=g.commandMax();return out;
}
function deployed(g,source='nijo'){
 g.state.covert.reserves[source]=100;g.state.command=g.commandMax();
 const stationed=g.dispatchCovert(source,{kind:'castle',castleId:'uchijo'},40,'station',request(g));assert(stationed.ok,stationed.message);
 g.state.command=g.commandMax();const outbound=g.departCovertDispatch(source,{kind:'castle',castleId:'takamatsu'},20,'scout',request(g));assert(outbound.accepted,outbound.message);
 g.state.command=g.commandMax();const small=g.dispatchCovert(source,{kind:'castle',castleId:'kawagoe'},10,'station',request(g));assert(small.ok);
 const returning=g.recallCovert(small.result.stationId,request(g));assert(returning.accepted);
 g.state.command=g.commandMax();return{stationed,outbound,returning};
}

test('mixed map recall is read-only until confirmed and conserves every surviving soldier with one command',()=>{
 const g=fixture(),marches=launch(g),missions=deployed(g);
 // The deployed record is the current survivor count, never its original size.
 g.state.covert.stations[0].count=17;
 const before=copy(g.state),troops=ordinary(g),units=special(g),q=g.mapTroopRecallQuote();
 assert(q.ok,q.message);assert.equal(q.totalTroops,6700);assert.equal(q.specialTroops,47);assert.equal(q.totalReturnedTroops,6747);assert.equal(q.sourceCount,11);assert.equal(q.marchCount,3);assert.equal(q.covertCount,3);
 assert.equal(q.destinationAfter,9200);assert.equal(q.commandCost,1);assert.deepEqual(q.cost,{});assert.deepEqual(g.state,before);
 assert(q.sources.filter(s=>s.kind.startsWith('covert')).every(s=>s.returnCastleId==='nijo'&&s.unitName==='足軽'));
 const result=g.recallAllMapTroops({homeCastleId:q.homeCastleId,confirmationKey:q.confirmationKey});assert(result.ok,result.message);
 assert.equal(g.state.troops,9200);assert.equal(ordinary(g),troops);assert.equal(special(g),units);assert.equal(g.state.covert.reserves.nijo,77);
 assert.equal(g.state.command,before.command-1);assert.deepEqual(g.state.resources,before.resources);assert.deepEqual(g.state.stats,before.stats);
 assert.equal(g.state.troopTransferSequence,before.troopTransferSequence+1);assert.equal(g.state.covert.sequence,before.covert.sequence+1);
 assert.equal(g.getMarchStatuses().length,0);assert.equal(g.state.covert.stations.length,0);assert.equal(g.state.covert.dispatches.length,0);
 assert(g.ownedCastles().every(c=>c.troops===0));assert(g.state.branches.every(b=>b.stationedTroops===0));assert.deepEqual(g.state.army,before.army);assert.deepEqual(E.marchingOfficerIds(g.state),[]);
 for(const id of marches.map(m=>m.targetCastleId))assert.deepEqual(g.state.castles[id],before.castles[id],'a recalled attack cannot damage or capture its target');
 assert.equal(result.completedMarches.length,3);assert(result.completedMarches.every(r=>r.status==='cancelled'&&!r.battle&&/返還はありません/.test(r.message)));
 assert.equal(result.completedDispatches.length,2);assert(result.completedDispatches.every(r=>r.recalled===true&&r.accepted===false&&r.status==='cancelled'&&/返還はありません/.test(r.message)));
 const loaded=E.fromSave(g.exportSave(),officers);assert.equal(ordinary(loaded),troops);assert.equal(special(loaded),units);assert.deepEqual(loaded.state.covert,g.state.covert);assert.deepEqual(loaded.state.marchHistory,g.state.marchHistory);
 const unchanged=copy(loaded.state);assert.deepEqual(loaded.resolveDueMarches(),[]);assert.deepEqual(loaded.settleCovertDue(),[]);assert.deepEqual(loaded.state,unchanged);
 const oldRequest=missions.outbound.march,again=loaded.departCovertDispatch('nijo',oldRequest.target,oldRequest.count,oldRequest.mode,{requestId:oldRequest.requestId,campaignId:oldRequest.campaignId,sequence:oldRequest.sequence});assert(again.idempotent);assert(!again.accepted);assert.equal(again.result.status,'cancelled');assert.deepEqual(loaded.state,unchanged);
 reject(loaded,{homeCastleId:q.homeCastleId,confirmationKey:q.confirmationKey},'MAP_TROOP_RECALL_CHANGED');reject(loaded,{},'NO_MAP_TROOPS_TO_RECALL');
});

test('the entire operation rejects overflow, including externally escrowed troops, and accepts the exact cap',()=>{
 for(const external of [false,true]){
  const g=fixture();launch(g);deployed(g);const options=external?{authoritative:true,externalSources:[{id:'vacant:inuyama',kind:'vacant',name:'犬山城の駐留兵',troops:1700,revision:4}]}:{},q=g.mapTroopRecallQuote(options);
  g.state.troops=E.ASSET_CAP-q.totalTroops+1;reject(g,options,'TROOP_CAPACITY');
  g.state.troops--;const exact=g.mapTroopRecallQuote(options),before=special(g);assert.equal(exact.availableCapacity,exact.totalTroops);assert.equal(exact.capacity,E.ASSET_CAP);
  const done=g.recallAllMapTroops({...options,confirmationKey:exact.confirmationKey});assert(done.ok,done.message);assert.equal(g.state.troops,E.ASSET_CAP);assert.equal(g.reservedTroops(),0);assert.equal(special(g),before);
  const loaded=E.fromSave(g.exportSave(),officers);assert.equal(loaded.state.troops,E.ASSET_CAP);assert.equal(loaded.reservedTroops(),0);assert.equal(special(loaded),before);
 }
});

test('exact confirmation follows source identity, survivors, returns, source pools and external revisions',()=>{
 const changes=[g=>g.state.castles.nijo.troops++,g=>g.state.branches[0].stationedTroops++,g=>g.state.troops++,g=>g.state.march.id='different-march',g=>g.state.march.troops--,g=>g.state.covert.stations[0].count--,g=>g.state.covert.dispatches[0].phase='returning',g=>g.state.covert.sequence++,g=>g.state.covert.reserves.nijo++,g=>g.state.castles.nijo.owner='在地衆'];
 for(const change of changes){const g=fixture();launch(g,1);deployed(g);const q=g.mapTroopRecallQuote();change(g);reject(g,{confirmationKey:q.confirmationKey},'MAP_TROOP_RECALL_CHANGED');}
 const g=fixture();launch(g);deployed(g);const extra={authoritative:true,externalSources:[{id:'vacant:inuyama',kind:'vacant',name:'空城の駐留兵',troops:50,revision:'2:70'}]},q=g.mapTroopRecallQuote(extra);
 reject(g,{...extra,externalSources:[{...extra.externalSources[0],revision:'3:70'}],confirmationKey:q.confirmationKey},'MAP_TROOP_RECALL_CHANGED');
 g.state.branches.reverse();g.state.marchQueue.reverse();g.state.covert.dispatches.reverse();g.state.resources.gold++;assert.equal(g.mapTroopRecallQuote(extra).confirmationKey,q.confirmationKey,'order and unrelated balances do not change the exact source plan');
});

test('authoritative field and rally markers cannot be returned offline or credit other members pooled soldiers',()=>{
 const g=fixture(),departures=launch(g,2),before=g.state.troops;
 E.setActiveMarches(g.state,departures.map((m,i)=>({...m,authority:'server',kind:i?'rally':'field',troops:i?50000:m.troops,army:[...m.profile.army]})));
 reject(g,{},'MAP_RECALL_ONLINE_REQUIRED');
 const extra={authoritative:true,externalSources:[{id:'alliance:personal-contribution',kind:'alliance',name:'自分の同盟部隊',troops:500,revision:2},{id:'vacant:inuyama',kind:'vacant',name:'空城の駐留兵',troops:800,revision:8}]},q=g.mapTroopRecallQuote(extra);
 assert(q.ok,q.message);assert.equal(q.totalTroops,5200+500+500+800);assert.equal(q.sources.find(row=>row.marchKind==='rally').troops,0);
 assert(g.recallAllMapTroops({...extra,confirmationKey:q.confirmationKey}).ok);assert.equal(g.state.troops,before+q.totalTroops);assert.equal(g.getMarchStatuses().length,0);
 assert.equal(g.state.marchHistory.length,2);assert(g.state.marchHistory.every(m=>m.status==='cancelled'));assert.doesNotThrow(()=>E.fromSave(g.exportSave(),officers));
 reject(g,{...extra,confirmationKey:q.confirmationKey},'MAP_TROOP_RECALL_CHANGED');
});

test('untrusted, duplicate and malformed external credits reject before changing any local source',()=>{
 const g=fixture(),row={id:'vacant:inuyama',kind:'vacant',name:'空城の駐留兵',troops:100,revision:1};
 reject(g,{externalSources:[row]},'MAP_RECALL_ONLINE_REQUIRED');
 for(const externalSources of [{},[row,row],[{...row,id:'castle:nijo'}],[{...row,id:123}],[{...row,id:undefined}],[{...row,troops:-1}],[{...row,troops:1.5}],[{...row,troops:E.ASSET_CAP+1}],[{...row,kind:'army'}],[{...row,revision:{a:1}}]])reject(g,{authoritative:true,externalSources},'INVALID_MAP_RECALL_SOURCES');
});

test('special survivors return to original pools after loss of a source or role, including exact 20000 capacity',()=>{
 for(const role of [{options:{isAdmin:true},source:'edo',unitName:'忍者'},{options:{},source:'nijo',unitName:'足軽'},{options:{isSento:true},source:'sento_gosho',unitName:'公家'}]){
  let g=fixture(role.options);g.state.covert.reserves[role.source]=20000;g.state.command=g.commandMax();const intent=request(g),r=g.departCovertDispatch(role.source,{kind:'castle',castleId:'uchijo'},20,'station',intent);assert(r.accepted,r.message);
  // Role retirement/source loss must not convert specialists into ordinary troops.
  if(role.source==='nijo')g.state.castles.nijo.owner='在地衆';
  else g=E.fromSave(g.exportSave(),officers,{isAdmin:false,isSento:false});
  g.state.command=g.commandMax();const count=special(g),q=g.mapTroopRecallQuote();assert(q.ok,q.message);
  const source=q.sources.find(row=>row.kind==='covert-dispatch');assert.equal(source.returnCastleId,role.source);assert.equal(source.unitName,role.unitName);
  const before=g.state.troops,normal=q.totalTroops,result=g.recallAllMapTroops({confirmationKey:q.confirmationKey});assert(result.ok,result.message);assert.equal(g.state.covert.reserves[role.source],20000);assert.equal(g.state.troops,before+normal);assert.equal(special(g),count);
  const loaded=E.fromSave(g.exportSave(),officers);assert.equal(loaded.state.covert.reserves[role.source],20000);assert.equal(special(loaded),count);assert.equal(loaded.state.covert.dispatches.length,0);
 }
 const bad=fixture();deployed(bad);bad.state.covert.reserves.nijo=20000;reject(bad,{},'COVERT_CAPACITY');
});

test('lost branches return surviving soldiers while shared court troops and staff personal backups remain correct',()=>{
 const g=fixture();g.state.castles.osaka.owner='在地衆';g._pruneBranches();assert(g.branch('osaka_north').retreating);
 const foreign=copy(g.state.castles.osaka),before=ordinary(g),q=g.mapTroopRecallQuote();assert(q.sources.some(row=>row.retreating));assert(g.recallAllMapTroops().ok);assert.equal(ordinary(g),before);assert.deepEqual(g.state.castles.osaka,foreign);assert.equal(g.branch('osaka_north'),null);
 const staff=make({startCastle:'himeji'}),personalHome=staff.state.home;staff.state.castles[personalHome].troops=321;assert(staff.setRoleAccess({isAdmin:false,isStaff:true}).ok);
 const buildings=copy(staff.state.buildings),base={id:'kyoto_gosho',revision:1,castleLevel:1,initial:{castleLevel:1,buildings},buildings,jobs:[],history:[],createdElapsedMs:0,updatedElapsedMs:0,accessSinceElapsedMs:0,clanSinceElapsedMs:0};assert(staff.applyStaffBase(base).ok);
 const shared=copy(staff.state.castles.kyoto_gosho),quote=staff.mapTroopRecallQuote();assert(quote.ok,quote.message);assert(!quote.sources.some(row=>row.kind==='castle'&&row.castleId==='kyoto_gosho'));assert(staff.recallAllMapTroops().ok);assert.deepEqual(staff.state.castles.kyoto_gosho,shared);assert.equal(staff.getStaffPersonalProgress().castle.troops,0);
 const loaded=E.fromSave(staff.exportSave(),officers,{isStaff:true,staffBase:staff.getStaffBase()});assert.equal(loaded.state.castles[personalHome].troops,0);assert.equal(loaded.getStaffPersonalProgress().castle.troops,0);assert.equal(loaded.state.troops,staff.state.troops);
});

test('empty maps, wrong homes, exhausted commands and sequence limits fail without partial returns',()=>{
 const empty=make();for(const c of empty.ownedCastles())empty.state.castles[c.id].troops=0;reject(empty,{},'NO_MAP_TROOPS_TO_RECALL');
 const g=fixture();deployed(g);reject(g,{homeCastleId:'osaka'},'TROOP_HOME_CHANGED');
 g.state.command=0;reject(g,{},'MAP_TROOP_RECALL_UNAVAILABLE');g.state.command=g.commandMax();g.state.troopTransferSequence=1000000000;reject(g,{},'TROOP_SEQUENCE_LIMIT');
 g.state.troopTransferSequence=0;g.state.covert.sequence=10000000;reject(g,{},'COVERT_LIMIT');g.state.covert.sequence=4;g.state.gameOver=true;reject(g,{},'MAP_TROOP_RECALL_UNAVAILABLE');
});

for(const [name,run] of tests){run();console.log('PASS '+name);}
console.log(`Map troop recall engine: ${tests.length} groups passed.`);
