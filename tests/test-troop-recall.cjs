'use strict';
// Finite soldiers move together; no live service or player save is accessed.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),scope={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),scope);
const officers=JSON.parse(JSON.stringify(scope.window.SENGOKU_OFFICERS));
const clone=value=>JSON.parse(JSON.stringify(value)),tests=[];
const test=(name,run)=>tests.push([name,run]);
const branch=(parent,troops,extra={})=>({id:parent+'_north',parentCastleId:parent,direction:'north',level:2,fallen:false,stationedTroops:troops,...extra});
function make(options={}){const g=new E({officers,seed:77,startCastle:'kiyosu',...options});g.state.resources={gold:900000,rice:900000,wood:900000,stone:900000};return g;}
function fixture(){
 const g=make();for(const c of g.ownedCastles())g.state.castles[c.id].troops=0;
 g.state.troops=4000;g.state.castles[g.state.home].troops=800;
 for(const [id,troops] of [['nijo',1200],['osaka',2300]])Object.assign(g.state.castles[id],{owner:g.state.clan,troops});
 g.state.branches=[branch('nijo',400),branch('osaka',500)];return g;
}
const total=g=>g.state.troops+g.ownedCastles().reduce((sum,c)=>sum+c.troops,0)+g.state.branches.reduce((sum,b)=>sum+(b.stationedTroops||0),0)+g.reservedTroops();
function rejected(g,options,code){const before=clone(g.state),result=g.recallAllTroops(options);assert.equal(result.ok,false);assert.equal(result.code,code);assert.deepEqual(g.state,before);return result;}

test('one read-only quote covers all finite castle and branch stock including the home garrison',()=>{
 const g=fixture(),before=clone(g.state),q=g.troopRecallQuote();
 assert(q.ok,q.message);assert.equal(q.totalTroops,5200);assert.equal(q.sourceCount,5);assert.equal(q.castleCount,3);assert.equal(q.branchCount,2);
 assert.equal(q.homeCastleId,g.state.home);assert.equal(q.homeName,g.castle(g.state.home).name);assert.equal(q.destinationBefore,4000);assert.equal(q.destinationAfter,9200);
 assert.equal(q.capacity,E.ASSET_CAP);assert.equal(q.availableCapacity,E.ASSET_CAP-4000);assert.equal(q.commandCost,1);assert.equal(q.troopTransferSequence,0);
 assert(q.sources.some(row=>row.id==='castle:'+g.state.home));assert(!q.sources.some(row=>row.kind==='army'));assert.deepEqual(g.state,before);
 q.sources[0].troops=1;assert.deepEqual(g.state,before,'quote rows must not mutate stored stock');
});

test('one recall conserves soldiers, spends one command, leaves resources and formations intact, and survives reload',()=>{
 const g=fixture(),before=clone(g.state),count=total(g),result=g.recallAllTroops({homeCastleId:g.state.home});
 assert(result.ok,result.message);assert.equal(g.state.troops,9200);assert.equal(total(g),count);assert.equal(g.state.command,before.command-1);assert.equal(g.state.troopTransferSequence,1);assert.equal(result.troopTransferSequence,1);
 assert.equal(result.totalTroops,5200);assert.match(result.message,/5か所.*5,200人.*本隊/);
 assert(g.ownedCastles().every(c=>c.troops===0));assert(g.state.branches.every(b=>b.stationedTroops===0));
 for(const key of ['resources','army','governors','officers','stats','home','jobs','march','marchQueue'])assert.deepEqual(g.state[key],before[key],key);
 for(const b of g.state.branches)assert.deepEqual(b,{...before.branches.find(old=>old.id===b.id),stationedTroops:0});
 const restored=E.fromSave(g.exportSave(),officers);assert.equal(total(restored),count);assert.equal(restored.state.troops,9200);assert.equal(restored.state.troopTransferSequence,1);
 rejected(restored,{homeCastleId:restored.state.home},'NO_TROOPS_TO_RECALL');
});

test('confirmation binds troop layout, army balance and sequence through asynchronous preflight',()=>{
 for(const change of [
  g=>{g.state.castles.nijo.troops--;g.state.castles.osaka.troops++;},
  g=>{g.state.troops++;},
  g=>{g.state.troopTransferSequence++;},
  g=>{g.state.castles.nijo.owner='在地衆';}
 ]){
  const g=fixture(),q=g.troopRecallQuote();assert.equal(typeof q.confirmationKey,'string');change(g);
  const current=g.troopRecallQuote(),result=rejected(g,{homeCastleId:q.homeCastleId,confirmationKey:q.confirmationKey},'TROOP_RECALL_CHANGED');
  assert.notEqual(current.confirmationKey,q.confirmationKey);assert.equal(result.confirmationKey,current.confirmationKey);
 }
 const g=fixture(),q=g.troopRecallQuote();g.state.resources.gold++;g.state.branches.reverse();
 assert.equal(g.troopRecallQuote().confirmationKey,q.confirmationKey,'resource changes and source iteration order do not change the confirmed troop plan');
 assert(g.recallAllTroops({homeCastleId:q.homeCastleId,confirmationKey:q.confirmationKey}).ok);
 const empty=g.troopRecallQuote();assert.equal(empty.ok,false);assert.equal(typeof empty.confirmationKey,'string');assert.notEqual(empty.confirmationKey,q.confirmationKey);
 rejected(g,{homeCastleId:q.homeCastleId,confirmationKey:q.confirmationKey},'TROOP_RECALL_CHANGED');
 const exhausted=fixture();exhausted.state.command=0;assert.equal(typeof exhausted.troopRecallQuote().confirmationKey,'string');
});

test('return uses transport room beyond recruitment capacity without changing ordinary recruitment limits',()=>{
 const g=fixture(),recruitment=g.troopCapacity();g.state.castles.nijo.troops=2500000;
 const before=total(g),result=g.recallAllTroops();assert(result.ok,result.message);assert.equal(g.state.troops,before);assert(g.state.troops>recruitment);assert.equal(g.troopCapacity(),recruitment);
 assert.equal(g.recruitTroops(100).ok,false);assert.equal(E.fromSave(g.exportSave(),officers).state.troops,g.state.troops);
});

test('overflow is all-or-none, including sums of multiple individually valid castle stocks',()=>{
 for(const many of [false,true]){
  const g=fixture();if(many){g.state.castles.nijo.troops=E.ASSET_CAP;g.state.castles.osaka.troops=E.ASSET_CAP;}else g.state.troops=E.ASSET_CAP-5199;
  const q=g.troopRecallQuote();assert(!q.ok);assert.equal(q.code,'TROOP_CAPACITY');assert(q.totalTroops>q.availableCapacity);assert.equal(q.destinationAfter,g.state.troops);
  rejected(g,{},'TROOP_CAPACITY');
 }
 const exact=fixture();exact.state.troops=E.ASSET_CAP-5200;assert(exact.recallAllTroops().ok);assert.equal(exact.state.troops,E.ASSET_CAP);
});

test('active marches keep their return room and remain unchanged after full-capacity recall',()=>{
 const g=fixture(),target=g.adjacentTargets().find(c=>g.previewBattle(c.id,'balanced',1000).ok);assert(target);
 const departure=g.departAttack(target.id,'balanced',1000);assert(departure.ok,departure.message);g.state.command=3;
 const reserved=g.reservedTroops(),marches=clone({march:g.state.march,queue:g.state.marchQueue,history:g.state.marchHistory});assert.equal(reserved,1000);
 const quantity=g.troopRecallQuote().totalTroops;g.state.troops=E.ASSET_CAP-reserved-quantity+1;rejected(g,{},'TROOP_CAPACITY');
 g.state.troops--;const before=total(g),q=g.troopRecallQuote();assert.equal(q.capacity,E.ASSET_CAP-reserved);assert.equal(q.availableCapacity,quantity);
 assert(g.recallAllTroops().ok);assert.equal(g.state.troops,E.ASSET_CAP-reserved);assert.equal(total(g),before);
 assert.deepEqual({march:g.state.march,queue:g.state.marchQueue,history:g.state.marchHistory},marches);
 const loaded=E.fromSave(g.exportSave(),officers);assert.equal(loaded.state.troops,g.state.troops);assert.equal(loaded.reservedTroops(),reserved);
});

test('fallen and lost-parent branches return only their stationed soldiers and prune emptied retreat records',()=>{
 const g=fixture();g.state.branches[0].fallen=true;g.state.castles.osaka.owner='在地衆';g._pruneBranches();
 assert(g.branch('osaka_north').retreating);const enemy=clone(g.state.castles.osaka),q=g.troopRecallQuote(),before=total(g);
 assert.equal(q.totalTroops,2900);assert.equal(q.branchCount,2);assert(q.sources.some(row=>row.retreating));
 assert(g.recallAllTroops().ok);assert.equal(total(g),before);assert.deepEqual(g.state.castles.osaka,enemy);assert.equal(g.branch('osaka_north'),null);
 assert.equal(g.branch('nijo_north').stationedTroops,0);assert(g.branch('nijo_north').fallen);assert.equal(g.branch('nijo_north').level,2);
});

test('empty and unavailable stock, command limits, sequence limits and changed homes never consume anything',()=>{
 const empty=make();for(const c of empty.ownedCastles())empty.state.castles[c.id].troops=0;empty.state.branches=[branch('nijo',0)];rejected(empty,{},'NO_TROOPS_TO_RECALL');
 const g=fixture();rejected(g,{homeCastleId:'osaka'},'TROOP_HOME_CHANGED');rejected(g,{homeCastleId:null},'TROOP_HOME_CHANGED');
 g.state.command=0;rejected(g,{},'TROOP_RECALL_UNAVAILABLE');g.state.command=3;g.state.troopTransferSequence=1000000000;rejected(g,{},'TROOP_SEQUENCE_LIMIT');
 g.state.troopTransferSequence=0;g.state.gameOver=true;rejected(g,{},'TROOP_RECALL_UNAVAILABLE');g.state.gameOver=false;g.state.castles[g.state.home].owner='在地衆';rejected(g,{},'TROOP_HOME_UNAVAILABLE');
 const waiting=make({isStaff:true});assert.equal(waiting.troopRecallQuote().ok,false);const before=clone(waiting.state);assert.equal(waiting.recallAllTroops().ok,false);assert.deepEqual(waiting.state,before);
});

test('ordinary ownership restrictions exclude protected castles even if a stale record names the player',()=>{
 const g=fixture();for(const id of ['edo','kagoshima','sento_gosho'])Object.assign(g.state.castles[id],{owner:g.state.clan,troops:999999});
 const protectedBefore=clone(Object.fromEntries(['edo','kagoshima','sento_gosho'].map(id=>[id,g.state.castles[id]]))),q=g.troopRecallQuote();
 assert.equal(q.totalTroops,5200);assert(!q.sources.some(row=>['edo','kagoshima','sento_gosho'].includes(row.castleId)));assert(g.recallAllTroops().ok);
 for(const [id,before] of Object.entries(protectedBefore))assert.deepEqual(g.state.castles[id],before);
});

test('staff recall excludes shared Kyoto and exact personal-home debit survives projection, reload and dismissal',()=>{
 const g=make({startCastle:'himeji'}),personalHome=g.state.home;g.state.castles[personalHome].troops=321;
 assert(g.setRoleAccess({isAdmin:false,isStaff:true}).ok);const buildings=clone(g.state.buildings),base={id:'kyoto_gosho',revision:1,castleLevel:1,initial:{castleLevel:1,buildings},buildings,jobs:[],history:[],createdElapsedMs:0,updatedElapsedMs:0,accessSinceElapsedMs:0,clanSinceElapsedMs:0};
 assert(g.applyStaffBase(base).ok);assert.equal(g.state.home,'kyoto_gosho');Object.assign(g.state.castles.nijo,{owner:g.state.clan,troops:123});g.state.command=3;
 const sharedBefore=clone(g.state.castles.kyoto_gosho),beforeArmy=g.state.troops,q=g.troopRecallQuote();assert(q.ok,q.message);assert(!q.sources.some(row=>row.castleId==='kyoto_gosho'));assert(q.sources.some(row=>row.castleId===personalHome));
 const result=g.recallAllTroops({homeCastleId:'kyoto_gosho'});assert(result.ok,result.message);assert.equal(g.state.troops,beforeArmy+q.totalTroops);assert.deepEqual(g.state.castles.kyoto_gosho,sharedBefore);
 assert.equal(g.state.castles[personalHome].troops,0);assert.equal(g.getStaffPersonalProgress().castle.troops,0);assert.equal(JSON.parse(g.exportSave()).state.staffService.personalHomeCastle.troops,0);
 assert(g.applyStaffBase({...base,revision:2,personalHome,personalHomeCastle:g.getStaffPersonalProgress().castle}).ok);assert.equal(g.state.castles[personalHome].troops,0);
 const restored=E.fromSave(g.exportSave(),officers,{isStaff:true,staffBase:g.getStaffBase()});assert.equal(restored.state.castles[personalHome].troops,0);assert.equal(restored.getStaffPersonalProgress().castle.troops,0);assert.equal(restored.state.troops,g.state.troops);
 assert(restored.setRoleAccess({isAdmin:false,isStaff:false}).ok);assert.equal(restored.state.home,personalHome);assert.equal(restored.state.castles[personalHome].troops,0);assert.equal(restored.state.troops,g.state.troops);
});

test('deputy and retired-emperor homes are the current destination and retained Kagoshima stock joins the main army',()=>{
 const deputy=make({isDeputy:true});assert.equal(deputy.state.home,'kagoshima');const old=deputy.troopRecallQuote();assert(old.ok);assert(deputy.recallAllTroops({homeCastleId:'kagoshima'}).ok);assert.equal(deputy.state.castles.kagoshima.troops,0);
 const sento=make({isDeputy:true,isSento:true});assert.equal(sento.state.home,'sento_gosho');const q=sento.troopRecallQuote();assert(q.ok,q.message);assert(q.sources.some(row=>row.castleId==='kagoshima'));
 rejected(sento,{homeCastleId:'kagoshima'},'TROOP_HOME_CHANGED');const sum=total(sento);assert(sento.recallAllTroops({homeCastleId:'sento_gosho'}).ok);assert.equal(total(sento),sum);assert.equal(sento.state.castles.kagoshima.troops,0);
});

for(const [name,run] of tests){run();console.log('PASS '+name);}
console.log(`Troop recall engine: ${tests.length} groups passed.`);
