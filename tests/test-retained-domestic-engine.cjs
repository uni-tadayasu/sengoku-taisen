'use strict';
const assert=require('node:assert/strict');
globalThis.window=globalThis;require('../officers-data.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const officers=globalThis.SENGOKU_OFFICERS,roles={isSento:true,isDeputy:true},copy=structuredClone;
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
function rich(options=roles){const g=new E({officers,clan:'島津家',seed:537,...options});g.state.resources=Object.fromEntries(D.resources.map(id=>[id,1000000]));g._cpuTurn=()=>[];return g;}
function read(g,access=roles){const loaded=E.fromSave(g.exportSave(),officers,access);loaded._cpuTurn=()=>[];return loaded;}
function select(g,id){const result=g.setDomesticBase(id);assert(result.ok,result.message);assert.equal(g.domesticBaseId(),id);return result;}

test('a verified dual residence selects either ledger without relocating or serializing the choice',()=>{
 const g=rich(),before=copy(g.state);assert(g.canManageRetainedDomestic());assert.equal(g.domesticBaseId(),'sento_gosho');assert(g.isSentoDomestic());assert.equal(g.buildingCatalog().length,12);
 select(g,'kagoshima');assert(!g.isSentoDomestic());assert.equal(g.buildingCatalog().length,64);assert.equal(g.buildingMax(),32);assert.equal(g.buildingLevel('farm'),2);assert.equal(g.state.home,'sento_gosho');assert.equal(g.state.cycle.home,'sento_gosho');assert.deepEqual(g.state,before);
 assert.equal(read(g).domesticBaseId(),'sento_gosho');assert(!Object.hasOwn(JSON.parse(g.exportSave()).state,'domesticBaseId'));
 select(g,'sento_gosho');assert.equal(g.buildingLevel('farm'),200);assert.equal(g.buildingMax(),200);assert.deepEqual(g.state,before);
});

test('Kagoshima pays for its own next level while completed Sento facilities remain independent',()=>{
 const g=rich();g.state.buildings.keep=16;g.state.buildings.farm=8;g.state.command=g.commandMax();select(g,'kagoshima');
 const before=copy(g.state.resources),quote=g.costs('farm'),command=g.state.command;assert(g.upgrade('farm').ok);assert.equal(g.state.command,command-1);assert.equal(g.state.jobs[0].targetLevel,9);assert.equal(g.state.sentoDevelopment.jobs.length,0);
 for(const id of D.resources)assert.equal(g.state.resources[id],before[id]-(quote[id]||0));
 select(g,'sento_gosho');const completed=copy(g.state);assert.equal(g.upgrade('farm').ok,false);assert.deepEqual(g.state,completed);assert.equal(g.state.sentoDevelopment.jobs.length,0);assert.equal(g.constructionChains(),1);
 g._advanceRealtime(30);const loaded=read(g);select(loaded,'kagoshima');assert.equal(loaded.constructionJobs().find(j=>j.id==='farm').targetLevel,9);loaded._advanceRealtime(90);
 assert.equal(loaded.state.buildings.farm,9);assert.equal(loaded.state.sentoDevelopment.buildings.farm,200);assert.equal(loaded.state.jobs.length,0);assert.equal(loaded.state.sentoDevelopment.jobs.length,0);assert.equal(loaded.state.stats.upgrades,1);assert.equal(loaded.state.home,'sento_gosho');
});

test('Kagoshima wall work leaves the completed Sento wall unchanged through view changes and reloads',()=>{
 const g=rich();g.state.buildings.keep=16;g.state.buildings.wall=5;g.state.castles.kagoshima.wall=5;g.state.command=g.commandMax();select(g,'kagoshima');assert(g.upgrade('wall').ok);select(g,'sento_gosho');const completed=copy(g.state);assert.equal(g.upgrade('wall').ok,false);assert.deepEqual(g.state,completed);
 const loaded=read(g);select(loaded,'kagoshima');loaded._advanceRealtime(60);assert.equal(loaded.state.buildings.wall,6);assert.equal(loaded.state.castles.kagoshima.wall,6);assert.equal(loaded.state.sentoDevelopment.buildings.wall,200);assert.equal(loaded.state.castles.sento_gosho.wall,200);
});

test('shared slot accounting cannot be bypassed by switching to the completed Sento town',()=>{
 const g=rich();g.state.buildings.keep=32;g.state.castles.nijo.owner=g.state.clan;g.state.command=g.commandMax();select(g,'kagoshima');const slots=g.constructionSlots(),ids=g.buildingCatalog().filter(row=>g.buildingLevel(row.id)<g.buildingMax(row.id)).map(row=>row.id);assert.equal(slots,27);
 for(const id of ids.slice(0,slots))assert(g.upgrade(id).ok,id);assert.equal(g.constructionChains(),slots);select(g,'sento_gosho');
 const before=copy(g.state);assert.equal(g.upgradeCastle('nijo').ok,false);assert.deepEqual(g.state,before);assert.equal(g.upgrade('farm').ok,false);assert.deepEqual(g.state,before);select(g,'kagoshima');assert.equal(g.upgrade(ids[slots]).ok,false);assert.deepEqual(g.state,before);
 assert(g.upgrade('farm').ok,'a paid successor uses the existing Kagoshima chain');assert.equal(g.constructionChains(),slots);const loaded=read(g);assert.equal(loaded.constructionChains(),slots);assert.equal(loaded.state.jobs.length,slots+1);assert.equal(loaded.state.sentoDevelopment.jobs.length,0);
});

test('the maximum Sento keep provides shared slots and paid private work remains loadable after title changes',()=>{
 const g=rich();g.state.buildings.keep=32;g.state.command=g.commandMax();select(g,'kagoshima');for(const id of ['farm','market','lumber','quarry','barracks','wall'])assert(g.upgrade(id).ok,id);assert.equal(g.constructionChains(),6);assert.equal(g.constructionSlots(),27);assert.equal(read(g).state.jobs.length,6);
 select(g,'sento_gosho');const before=copy(g.state);assert.equal(g.upgrade('farm').ok,false);assert.deepEqual(g.state,before);
 const departed=read(g,{isDeputy:true});assert.equal(read(departed,{isDeputy:true}).state.jobs.length,6);departed._advanceRealtime(60);assert.equal(departed.state.jobs.length,0);assert.equal(departed.state.sentoDevelopment.jobs.length,0);
 const high=rich();high.state.command=high.commandMax();select(high,'kagoshima');for(const id of ['keep','farm','market','lumber','quarry','barracks','wall','academy'])assert(high.upgrade(id).ok,id);
 const dropped=read(read(high),{isDeputy:true});assert.equal(dropped.state.jobs.length,8);assert.equal(read(dropped,{isDeputy:true}).state.jobs.length,8);assert.equal(dropped.commandMax(),3);dropped._advanceRealtime(120);assert.equal(dropped.state.jobs.length,0);
});

test('economy, capacity, command recovery and research capability do not depend on the selected town',()=>{
 const g=rich();g.state.buildings.keep=24;g.state.buildings.farm=15;g.state.buildings.academy=5;g.state.buildings.gold_mine=4;g.state.command=0;
 const expected=copy(g.effectiveBuildings()),income=copy(g.income()),capacity=g.troopCapacity(),slots=g.constructionSlots(),maximum=g.commandMax();assert.equal(expected.farm,200);assert.equal(expected.market,200);assert.equal(expected.gold_mine,4);assert.equal(g.domesticCapabilityLevel('academy'),200);
 select(g,'kagoshima');assert.deepEqual(g.effectiveBuildings(),expected);assert.deepEqual(g.income(),income);assert.equal(g.troopCapacity(),capacity);assert.equal(g.commandMax(),maximum);assert.equal(g.constructionSlots(),slots);const withKagoshima=read(g);select(withKagoshima,'kagoshima');const withSento=read(g);withKagoshima._advanceRealtime(40);withSento._advanceRealtime(40);assert.equal(withKagoshima.state.command,2);assert.equal(withSento.state.command,2);assert.deepEqual(withKagoshima.state.resources,withSento.state.resources);
 withKagoshima.state.tech.commerce=2;withSento.state.tech.commerce=2;assert(withKagoshima.research('commerce').ok);assert(withSento.research('commerce').ok);assert.deepEqual(withKagoshima.state.jobs,withSento.state.jobs);
});

test('monthly events, garrisons and the campaign boundary produce identical saves in either town',()=>{
 const source=rich();source.state.buildings.keep=32;source.state.buildings.wall=32;source.state.buildings.farm=22;source.state.buildings.market=24;
 const palace=read(source),kagoshima=read(source);select(kagoshima,'kagoshima');palace._advanceRealtime(241);kagoshima._advanceRealtime(241);assert.deepEqual(kagoshima.state,palace.state);
 palace._settleCycle(palace.state.cycle.index+1);kagoshima._settleCycle(kagoshima.state.cycle.index+1);assert.deepEqual(kagoshima.state,palace.state);assert.equal(palace.state.castles.sento_gosho.wall,200);assert.equal(kagoshima.state.home,'sento_gosho');
});

test('the personal catalogue supports extra facilities and governors under the original unlock and level rules',()=>{
 const g=rich();g.state.buildings.keep=32;g.state.command=g.commandMax();select(g,'kagoshima');assert(g.buildingUnlock('gold_mine').ok);assert(g.upgrade('gold_mine').ok);g._advanceRealtime(60);assert.equal(g.state.buildings.gold_mine,1);
 const officer=g.state.officers.find(id=>!g.state.army.includes(id));assert(officer);assert(g.assignGovernor('gold_mine',officer).ok);const loaded=read(g);assert.equal(loaded.state.governors.gold_mine,officer);assert.equal(loaded.effectiveBuildings().gold_mine,1);select(loaded,'kagoshima');loaded.state.buildings.farm=32;const before=copy(loaded.state);assert.equal(loaded.upgrade('farm').ok,false);assert.deepEqual(loaded.state,before);
 select(loaded,'sento_gosho');assert.equal(loaded.buildingCatalog().length,12);assert.equal(loaded.upgrade('gold_mine').ok,false);
});

test('Sento automatic placement preserves working private governors and reports only its selected facilities',()=>{
 const g=rich();g.state.buildings.keep=32;g.state.buildings.gold_mine=4;select(g,'kagoshima');const held=g.state.officers.find(id=>!g.state.army.includes(id));assert(g.assignGovernor('gold_mine',held).ok);select(g,'sento_gosho');
 const before=copy(g.state),plan=g.planGovernorAssignments();assert(plan.ok);assert.deepEqual(g.state,before);assert.equal(plan.governors.gold_mine,held);assert(plan.assignments.every(item=>item.officerId!==held));assert.equal(plan.facilityCount,12);assert.equal(plan.assignments.length,12);assert.equal(plan.assignedCount,plan.assignments.filter(item=>item.officerId).length);assert.equal(plan.vacantCount,12-plan.assignedCount);assert.equal(plan.vacantCount,plan.staffingVacantCount+plan.budgetLimitedCount);
 const payroll=g.governorPayroll(plan.governors);assert.equal(payroll.count,plan.assignedCount+1);assert.equal(plan.monthlySalary,payroll.gold);assert.equal(plan.projectedRawNetGold,g.income({governors:plan.governors}).rawNet.gold);
 assert(g.autoAssignGovernors().ok);assert.equal(g.state.governors.gold_mine,held);assert.equal(read(g).state.governors.gold_mine,held);assert.equal(g.effectiveBuildings().gold_mine,4);
});

test('combined Sento placement reserves private governors before filling branch vacancies',()=>{
 const g=rich();g.state.buildings.keep=32;g.state.buildings.gold_mine=4;g.state.castles.nijo.owner=g.state.clan;g.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:1,fallen:false,commanders:[]}];select(g,'kagoshima');const held=g.state.officers.find(id=>!g.state.army.includes(id));assert(g.assignGovernor('gold_mine',held).ok);select(g,'sento_gosho');
 assert(g.branchCommanderAutoPlan('all').formations.some(formation=>formation.commanders.includes(held)),'an explicit branch reassignment can still transfer a governor');
 const before=copy(g.state),plan=g.planGovernorAssignments();assert(plan.ok);assert.deepEqual(g.state,before);assert.equal(plan.governors.gold_mine,held);assert(plan.branchFormations.every(formation=>!formation.commanders.includes(held)));assert(plan.assignments.every(item=>item.officerId!==held));
 assert(g.autoAssignGovernors().ok);assert.equal(g.state.governors.gold_mine,held);assert(g.state.branches.every(branch=>!branch.commanders.includes(held)));assert.equal(new Set([...g.state.army,...Object.values(g.state.governors),...g.state.branches.flatMap(branch=>branch.commanders)]).size,g.state.army.length+Object.keys(g.state.governors).length+g.state.branches.reduce((sum,branch)=>sum+branch.commanders.length,0));
});

test('Sento payroll budgeting includes preserved private posts even when troop upkeep exceeds income',()=>{
 const g=rich();g.state.buildings.keep=32;g.state.buildings.gold_mine=4;g.state.troops=10000000;select(g,'kagoshima');const held=g.state.officers.find(id=>!g.state.army.includes(id));assert(g.assignGovernor('gold_mine',held).ok);select(g,'sento_gosho');
 const preservedIncome=g.income({governors:{gold_mine:held}}),plan=g.planGovernorAssignments();assert(preservedIncome.rawNet.gold<0);assert(plan.ok);assert.equal(plan.governors.gold_mine,held);assert(plan.projectedRawNetGold>=preservedIncome.rawNet.gold);assert.equal(plan.monthlySalary,g.governorPayroll(plan.governors).gold);assert.equal(plan.vacantCount,plan.staffingVacantCount+plan.budgetLimitedCount);assert(plan.assignments.every(item=>item.officerId!==held));
});

test('unverified flags, wrong castles, role loss and ownership loss cannot retain a Kagoshima editing context',()=>{
 for(const access of [{},{isSento:true},{isStaff:true},{isAdmin:true}]){const g=rich(access);g.state.castles.kagoshima.owner=g.state.clan;g.state.castles.sento_gosho.owner=g.state.clan;g.state.isDeputy=true;g.state.isSento=true;const before=copy(g.state);assert.equal(g.setDomesticBase('kagoshima').ok,false);assert.equal(g.canManageRetainedDomestic(),false);assert.deepEqual(g.state,before);}
 const previous=rich();previous.state.buildings.keep=32;previous.state.command=7;const revoked=read(previous,{isSento:true});assert.equal(revoked.state.command,7);assert.equal(revoked.commandMax(),28);assert.equal(revoked.setDomesticBase('kagoshima').ok,false);
 const g=rich();for(const id of ['edo','kyoto_gosho','nijo','',null,{id:'kagoshima'}]){const before=copy(g.state);assert.equal(g.setDomesticBase(id).ok,false);assert.deepEqual(g.state,before);}
 select(g,'kagoshima');g.state.castles.kagoshima.owner='在地衆';assert.equal(g.domesticBaseId(),'sento_gosho');assert.equal(g.setDomesticBase('kagoshima').ok,false);g.state.castles.kagoshima.owner=g.state.clan;assert.equal(g.domesticBaseId(),'sento_gosho');
 select(g,'kagoshima');assert(g.setRoleAccess({isSento:true}).ok);assert.equal(g.domesticBaseId(),'sento_gosho');assert.equal(g.setDomesticBase('kagoshima').ok,false);assert(g.setRoleAccess(roles).ok);assert.equal(g.domesticBaseId(),'sento_gosho');
 const normal=rich({isDeputy:true});assert(normal.setDomesticBase('kagoshima').ok);assert.equal(normal.buildingCatalog().length,64);assert.equal(normal.setDomesticBase('sento_gosho').ok,false);
});
console.log(checks+' retained Kagoshima domestic engine scenarios passed.');
